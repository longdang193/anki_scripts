/**
 * @meta
 * name: test-module-exports
 * type: test
 * domain: testing
 * responsibility:
 *   - Verify all exported functions are actually exported
 *   - Check that imports match exports
 *   - Detect missing exports that cause runtime errors
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

/**
 * Extract export statements from a file
 */
export function extractExports(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const exports = [];
  
  // Named exports: export [async] function name() or export const name =
  const namedExportRegex = /export\s+(?:async\s+)?(?:function|const|let|var|class)\s+(\w+)/g;
  let match;
  while ((match = namedExportRegex.exec(content)) !== null) {
    exports.push({ name: match[1], type: 'named' });
  }
  
  // Export { name1, name2 } from ...
  const reExportRegex = /export\s+\{([^}]+)\}/g;
  while ((match = reExportRegex.exec(content)) !== null) {
    match[1].split(',').forEach(item => {
      const name = item.trim().split(/\s+/)[0];
      if (name) exports.push({ name, type: 'named' });
    });
  }
  
  // Default export: export default
  if (content.includes('export default')) {
    exports.push({ name: 'default', type: 'default' });
  }
  
  return exports;
}

/**
 * Extract import statements from a file
 */
export function extractImports(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  const imports = [];
  
  // import { name1, name2 } from ...
  const namedImportRegex = /import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]/g;
  let match;
  while ((match = namedImportRegex.exec(content)) !== null) {
    const names = match[1].split(',').map(n => n.trim().split(/\s+/)[0]);
    const from = match[2];
    names.forEach(name => {
      imports.push({ name, from, type: 'named' });
    });
  }
  
  // import name from ...
  const defaultImportRegex = /import\s+(\w+)\s+from\s+['"]([^'"]+)['"]/g;
  while ((match = defaultImportRegex.exec(content)) !== null) {
    imports.push({ name: match[1], from: match[2], type: 'default' });
  }
  
  return imports;
}

/**
 * Test source files for export/import consistency
 */
export function testSourceFiles() {
  const srcDir = path.join(rootDir, 'src');
  const files = fs.readdirSync(srcDir).filter(f => f.endsWith('.js'));
  const errors = [];
  
  console.log('\n📁 Testing module exports in src/...\n');
  
  // Build export map
  const exports = new Map();
  files.forEach(file => {
    const filePath = path.join(srcDir, file);
    const fileExports = extractExports(filePath);
    exports.set(file, fileExports);
  });
  
  // Check imports match exports
  files.forEach(file => {
    const filePath = path.join(srcDir, file);
    const fileImports = extractImports(filePath);
    
    fileImports.forEach(imp => {
      // Only check relative imports
      if (imp.from.startsWith('./') || imp.from.startsWith('../')) {
        const importedFile = path.basename(imp.from);
        const importedExports = exports.get(importedFile);
        
        if (importedExports) {
          const hasExport = importedExports.some(exp => {
            if (imp.type === 'default') {
              return exp.type === 'default';
            } else {
              return exp.name === imp.name && exp.type === 'named';
            }
          });
          
          if (!hasExport) {
            errors.push({
              file,
              import: imp.name,
              from: imp.from,
              error: `"${imp.name}" is not exported from "${importedFile}"`
            });
            console.log(`❌ ${file}: imports "${imp.name}" from "${imp.from}"`);
            console.log(`   Available exports: ${importedExports.map(e => e.name).join(', ') || 'none'}`);
          } else {
            console.log(`✅ ${file}: imports "${imp.name}" from "${imp.from}"`);
          }
        }
      }
    });
  });
  
  return errors;
}

/**
 * Test template files for import/export consistency
 */
export function testTemplateFiles() {
  const noteTypesDir = path.join(rootDir, 'note_types');
  const errors = [];
  
  console.log('\n📄 Testing template imports...\n');
  
  // Build export map from src/
  const srcDir = path.join(rootDir, 'src');
  const srcFiles = fs.readdirSync(srcDir).filter(f => f.endsWith('.js'));
  const exports = new Map();
  
  srcFiles.forEach(file => {
    const filePath = path.join(srcDir, file);
    const fileExports = extractExports(filePath);
    // Map deployed filename (with _ prefix) to exports
    const deployedName = `_${file}`;
    exports.set(deployedName, fileExports);
    // Also map original filename
    exports.set(file, fileExports);
  });
  
  function scanDirectory(dir, relativePath = '') {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    
    entries.forEach(entry => {
      const fullPath = path.join(dir, entry.name);
      const relPath = path.join(relativePath, entry.name);
      
      if (entry.isDirectory()) {
        scanDirectory(fullPath, relPath);
      } else if (entry.name.endsWith('.html')) {
        const imports = extractImports(fullPath);
        
        imports.forEach(imp => {
          if (imp.from.startsWith('./')) {
            const importedFile = path.basename(imp.from);
            const importedExports = exports.get(importedFile);
            
            if (importedExports) {
              const hasExport = importedExports.some(exp => {
                if (imp.type === 'default') {
                  return exp.type === 'default';
                } else {
                  return exp.name === imp.name && exp.type === 'named';
                }
              });
              
              if (!hasExport) {
                errors.push({
                  file: relPath,
                  import: imp.name,
                  from: imp.from,
                  error: `"${imp.name}" is not exported from "${importedFile}"`
                });
                console.log(`❌ ${relPath}: imports "${imp.name}" from "${imp.from}"`);
                console.log(`   Available exports: ${importedExports.map(e => e.name).join(', ') || 'none'}`);
              } else {
                console.log(`✅ ${relPath}: imports "${imp.name}" from "${imp.from}"`);
              }
            }
          }
        });
      }
    });
  }
  
  scanDirectory(noteTypesDir);
  
  return errors;
}

/**
 * Main test runner
 */
export function runTests() {
  console.log('🧪 Testing Module Exports\n');
  console.log('='.repeat(60));
  
  const sourceErrors = testSourceFiles();
  const templateErrors = testTemplateFiles();
  
  const totalErrors = sourceErrors.length + templateErrors.length;
  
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

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runTests();
}







