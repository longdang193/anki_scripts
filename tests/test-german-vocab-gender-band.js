import assert from 'assert';
import fs from 'fs';
import path from 'path';

function run() {
  const html = fs.readFileSync(path.resolve('note_types/german_vocab/german_vocab_card_1_02_back.html'), 'utf8');
  const css = fs.readFileSync(path.resolve('note_types/german_vocab/styles/card-components.css'), 'utf8');

  assert.match(
    html,
    /toLowerCase\(\)\.replace\(\/\\s\+\/g, ""\)/,
    'Gender band should normalize whitespace before CSS matching'
  );

  assert.match(
    css,
    /data-gender="der\/die"\][^}]*#001d6c 50%, #c6285d 50%/s,
    'der/die should render navy then red'
  );

  assert.match(
    css,
    /data-gender="die\/der"\][^}]*#c6285d 50%, #001d6c 50%/s,
    'die/der should render red then navy'
  );

  assert.doesNotMatch(
    css,
    /data-gender\*="die\/der"\][^}]*#001d6c 50%, #c6285d 50%/s,
    'die/der should not share der/die gradient'
  );

  console.log('✅ German gender combo bands keep article order');
}

run();
