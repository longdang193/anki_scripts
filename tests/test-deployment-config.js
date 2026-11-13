/**
 * @meta
 * name: test-deployment-config
 * type: test
 * domain: testing
 * responsibility:
 *   - Verify all source files referenced in templates are in deploy-config.json
 *   - Check for missing deployment mappings
 *   - Ensure consistency between templates and deployment config
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// Load deployment configuration
const deployConfigPath = path.join(rootDir, 'tools', 'deploy-config.json');
const deployConfig = JSON.parse(fs.readFileSync(deployConfigPath, 'utf-8'));

// Build set of all deployed filenames
const deployedFiles = new Set();
Object.values(deployConfig.sharedScripts || {}).forEach(name => deployedFiles.add(name));
Object.values(deployConfig.sharedStyles || {}).forEach(name => deployedFiles.add(name));
Object.values(deployConfig.sharedData || {}).forEach(name => deployedFiles.add(name));
Object.values(deployConfig.sharedScriptAliases || {}).flat().forEach(name => deployedFiles.add(name));
Object.values(deployConfig.sharedDataAliases || {}).flat().forEach(name => deployedFiles.add(name));
Object.values(deployConfig.packages || {}).forEach(pkg => {
  if (pkg.scripts) {
    Object.values(pkg.scripts).forEach(name => deployedFiles.add(name));
  }
  if (pkg.styles) {
    Object.values(pkg.styles).forEach(name => deployedFiles.add(name));
  }
});

function getConfiguredMappings() {
  const mappings = [];
  for (const key of ['sharedScripts', 'sharedStyles', 'sharedData']) {
    for (const [source, destination] of Object.entries(deployConfig[key] || {})) {
      mappings.push({ source, destination });
    }
  }
  for (const key of ['sharedScriptAliases', 'sharedDataAliases']) {
    for (const [source, destinations] of Object.entries(deployConfig[key] || {})) {
      for (const destination of destinations) mappings.push({ source, destination });
    }
  }
  for (const pkg of Object.values(deployConfig.packages || {})) {
    for (const section of ['scripts', 'styles']) {
      for (const [source, destination] of Object.entries(pkg[section] || {})) {
        mappings.push({ source, destination });
      }
    }
  }
  return mappings;
}

function testConfiguredSources() {
  const errors = [];
  for (const mapping of getConfiguredMappings()) {
    const sourcePath = path.join(rootDir, mapping.source);
    if (!fs.existsSync(sourcePath)) {
      errors.push(`missing configured source: ${mapping.source} -> ${mapping.destination}`);
    }
  }
  return errors;
}

function testRemovedLegacyMermaidRendererAlias() {
  const aliases = deployConfig.sharedScriptAliases?.['src/mermaidRenderer.js'] || [];
  return aliases.includes('_mermaidRenderer.js')
    ? ['legacy Mermaid renderer alias still configured: src/mermaidRenderer.js -> _mermaidRenderer.js']
    : [];
}

function testConfiguredCssImports() {
  const errors = [];
  for (const [source] of Object.entries(deployConfig.sharedStyles || {})) {
    const sourcePath = path.join(rootDir, source);
    for (const imported of extractCSSImports(sourcePath)) {
      const importedFile = path.basename(imported);
      if (!deployedFiles.has(importedFile)) {
        errors.push(`CSS import is not deployed: ${source} -> ${imported}`);
      }
    }
  }
  return errors;
}

/**
 * Extract all import statements from a file
 */
function extractImports(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const importRegex = /import\s+(?:(?:\{[^}]*\}|\*\s+as\s+\w+|\w+)(?:\s*,\s*(?:\{[^}]*\}|\*\s+as\s+\w+|\w+))*\s+from\s+)?['"]([^'"]+)['"]/g;
  const imports = [];
  let match;
  
  while ((match = importRegex.exec(content)) !== null) {
    imports.push(match[1]);
  }
  
  return imports;
}

/**
 * Extract all CSS link hrefs from a file
 */
function extractCSSLinks(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const linkRegex = /<link\s+[^>]*href=['"]([^'"]+)['"]/g;
  const links = [];
  let match;
  
  while ((match = linkRegex.exec(content)) !== null) {
    links.push(match[1]);
  }
  
  return links;
}

function extractScriptSources(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const scriptRegex = /<script\s+[^>]*src=['"]([^'"]+)['"]/gi;
  const scripts = [];
  let match;

  while ((match = scriptRegex.exec(content)) !== null) {
    scripts.push(match[1]);
  }

  return scripts;
}

function extractCSSImports(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const importRegex = /@import\s+(?:url\(\s*)?['"]([^'"]+)['"]\s*\)?/gi;
  const imports = [];
  let match;

  while ((match = importRegex.exec(content)) !== null) imports.push(match[1]);
  return imports;
}

/**
 * Test all template files
 */
function testTemplates() {
  const noteTypesDir = path.join(rootDir, 'note_types');
  const errors = [];
  const warnings = [];
  
  console.log('\n📄 Testing template files...\n');
  
  function scanDirectory(dir, relativePath = '') {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    
    entries.forEach(entry => {
      const fullPath = path.join(dir, entry.name);
      const relPath = path.join(relativePath, entry.name);
      
      if (entry.isDirectory()) {
        scanDirectory(fullPath, relPath);
      } else if (entry.name.endsWith('.html')) {
        const imports = extractImports(fullPath);
        const scriptSources = extractScriptSources(fullPath);
        const cssLinks = [...extractCSSLinks(fullPath), ...extractCSSImports(fullPath)];
        
        // Check JavaScript imports and ordinary script sources
        [...imports, ...scriptSources].forEach(importPath => {
          if (!importPath.startsWith('http')) {
            const importedFile = path.basename(importPath);
            
            // Skip if it's a note-type-specific file (starts with _gv_, _sa2_, etc.)
            if (importedFile.match(/^_[a-z0-9]+_/)) {
              console.log(`⚠️  ${relPath}: ${importPath} (note-type-specific, not in shared config)`);
              warnings.push({ file: relPath, importPath, type: 'note-type-specific' });
            } else if (!deployedFiles.has(importedFile)) {
              errors.push({
                file: relPath,
                importPath,
                error: `imported file "${importedFile}" not found in deploy-config.json`
              });
              console.log(`❌ ${relPath}: ${importPath}`);
              console.log(`   "${importedFile}" not in deploy-config.json`);
            } else {
              console.log(`✅ ${relPath}: ${importPath}`);
            }
          }
        });
        
        // Check CSS links
        cssLinks.forEach(linkPath => {
          if (!linkPath.startsWith('http')) {
            const cssFile = path.basename(linkPath);
            
            // Skip if it's a note-type-specific file
            if (cssFile.match(/^_[a-z0-9]+_/)) {
              console.log(`⚠️  ${relPath}: CSS ${linkPath} (note-type-specific)`);
            } else if (!deployedFiles.has(cssFile)) {
              errors.push({
                file: relPath,
                importPath: linkPath,
                error: `CSS file "${cssFile}" not found in deploy-config.json`
              });
              console.log(`❌ ${relPath}: CSS ${linkPath}`);
              console.log(`   "${cssFile}" not in deploy-config.json`);
            } else {
              console.log(`✅ ${relPath}: CSS ${linkPath}`);
            }
          }
        });
      }
    });
  }
  
  scanDirectory(noteTypesDir);
  
  return { errors, warnings };
}

/**
 * Main test runner
 */
function runTests() {
  console.log('🧪 Testing Deployment Configuration\n');
  console.log('='.repeat(60));
  
  const { errors: templateErrors, warnings } = testTemplates();
  const errors = [
    ...templateErrors,
    ...testConfiguredSources(),
    ...testConfiguredCssImports(),
    ...testRemovedLegacyMermaidRendererAlias(),
  ];
  
  console.log('\n' + '='.repeat(60));
  console.log(`\n📊 Results: ${errors.length} error(s), ${warnings.length} warning(s)\n`);
  
  if (errors.length > 0) {
    console.log('❌ Tests FAILED\n');
    process.exit(1);
  } else {
    console.log('✅ All tests PASSED\n');
    process.exit(0);
  }
}

runTests();







