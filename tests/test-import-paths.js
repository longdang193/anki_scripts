/**
 * @meta
 * name: test-import-paths
 * type: test
 * domain: testing
 * responsibility:
 *   - Verify import paths in source files match deployed filenames
 *   - Check template imports match deployed filenames
 *   - Detect import path mismatches that cause 404 errors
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

// Build mapping of source files to deployed names
const sourceToDeployed = new Map();
Object.entries(deployConfig.sharedScripts || {}).forEach(([source, deployed]) => {
  sourceToDeployed.set(path.basename(source), deployed);
});

// Build reverse mapping (deployed name -> source file)
const deployedToSource = new Map();
Object.entries(deployConfig.sharedScripts || {}).forEach(([source, deployed]) => {
  deployedToSource.set(deployed, path.basename(source));
});

const legacySharedScriptAliases = {
  'src/audioAutoplay.js': '_gv_audioAutoplay.js',
  'src/contextHighlighter.js': '_gv_contextHighlighter.js',
  'src/pronunciationTooltips.js': '_gv_pronunciationTooltips.js',
  'src/separators.js': '_gv_separators.js',
};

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
 * Check if import path matches deployed filename
 */
function checkImportPath(importPath, filePath) {
  // Skip non-relative imports
  if (!importPath.startsWith('./') && !importPath.startsWith('../')) {
    return { valid: true, reason: 'external or absolute import' };
  }
  
  // Extract filename from import path
  const importedFile = path.basename(importPath);
  
  // Check if it's a shared script that should match deployed name
  const sourceBasename = path.basename(filePath);
  const sourceFile = sourceToDeployed.get(sourceBasename);
  
  // If this file is deployed, check if imports match deployed names
  if (sourceFile) {
    // Check if imported file is also a shared script
    const importedDeployed = deployedToSource.get(importedFile);
    if (importedDeployed) {
      // Import should use deployed name (with _ prefix)
      if (importedFile.startsWith('_')) {
        return { valid: true, reason: 'uses deployed filename' };
      } else {
        return { 
          valid: false, 
          reason: `should use deployed filename "${importedFile}" instead of "${importPath}"`,
          expected: importedFile
        };
      }
    }
  }
  
  // Check if importing from domUtils (common mistake)
  if (importPath.includes('domUtils.js') && !importPath.includes('_domUtils.js')) {
    return { 
      valid: false, 
      reason: 'should use "_domUtils.js" (deployed filename) instead of "domUtils.js"',
      expected: importPath.replace('domUtils.js', '_domUtils.js')
    };
  }
  
  return { valid: true, reason: 'local import' };
}

/**
 * Test all source files in src/
 */
function testSourceFiles() {
  const srcDir = path.join(rootDir, 'src');
  const files = fs.readdirSync(srcDir).filter(f => f.endsWith('.js'));
  const errors = [];
  
  console.log('\n📁 Testing source files in src/...\n');
  
  files.forEach(file => {
    const filePath = path.join(srcDir, file);
    const imports = extractImports(filePath);
    
    imports.forEach(importPath => {
      const result = checkImportPath(importPath, filePath);
      if (!result.valid) {
        errors.push({
          file,
          importPath,
          error: result.reason,
          expected: result.expected
        });
        console.log(`❌ ${file}: ${importPath}`);
        console.log(`   ${result.reason}`);
        if (result.expected) {
          console.log(`   Expected: ${result.expected}`);
        }
      } else {
        console.log(`✅ ${file}: ${importPath} (${result.reason})`);
      }
    });
  });
  
  return errors;
}

/**
 * Test all template files in note_types/
 */
function testTemplateFiles() {
  const noteTypesDir = path.join(rootDir, 'note_types');
  const errors = [];
  
  console.log('\n📄 Testing template files in note_types/...\n');
  
  function scanDirectory(dir, relativePath = '') {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    
    entries.forEach(entry => {
      const fullPath = path.join(dir, entry.name);
      const relPath = path.join(relativePath, entry.name);
      
      if (entry.isDirectory()) {
        scanDirectory(fullPath, relPath);
      } else if (entry.name.endsWith('.html')) {
        const imports = extractImports(fullPath);
        
        imports.forEach(importPath => {
          // Templates should import deployed filenames (with _ prefix)
          const importedFile = path.basename(importPath);
          
          // Check if it's a shared script
          const sourceFile = deployedToSource.get(importedFile);
          if (sourceFile && !importedFile.startsWith('_')) {
            errors.push({
              file: relPath,
              importPath,
              error: `should use deployed filename "${importedFile}" instead of "${importPath}"`,
              expected: importPath.replace(path.basename(importPath), importedFile)
            });
            console.log(`❌ ${relPath}: ${importPath}`);
            console.log(`   Should use deployed filename "${importedFile}"`);
          } else {
            console.log(`✅ ${relPath}: ${importPath}`);
          }
        });
      }
    });
  }
  
  scanDirectory(noteTypesDir);
  
  return errors;
}

function testLegacySharedScriptAliases() {
  const errors = [];
  const configuredAliases = deployConfig.sharedScriptAliases || {};

  Object.entries(legacySharedScriptAliases).forEach(([source, alias]) => {
    const aliases = configuredAliases[source] || [];
    if (!aliases.includes(alias)) {
      errors.push({ source, alias });
      console.log(`❌ Missing deployment alias: ${source} -> ${alias}`);
    } else {
      console.log(`✅ Deployment alias: ${source} -> ${alias}`);
    }
  });

  return errors;
}

/**
 * Main test runner
 */
function runTests() {
  console.log('🧪 Testing Import Paths\n');
  console.log('='.repeat(60));
  
  const sourceErrors = testSourceFiles();
  const templateErrors = testTemplateFiles();
  const aliasErrors = testLegacySharedScriptAliases();
  
  const totalErrors = sourceErrors.length + templateErrors.length + aliasErrors.length;
  
  console.log('\n' + '='.repeat(60));
  console.log(`\n📊 Results: ${totalErrors} error(s) found\n`);
  
  if (totalErrors > 0) {
    console.log('❌ Tests FAILED\n');
    process.exit(1);
  } else {
    console.log('✅ All tests PASSED\n');
    process.exit(0);
  }
}

runTests();







