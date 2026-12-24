import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sharedScript = fs.readFileSync(path.join(rootDir, 'packages', 'matching', '_matching_shared.js'), 'utf8');
const frontScript = fs.readFileSync(path.join(rootDir, 'packages', 'matching', '_matching_front.js'), 'utf8');
const backScript = fs.readFileSync(path.join(rootDir, 'packages', 'matching', '_matching_back.js'), 'utf8');

function payloadSignature(cardId, items) {
  let hash = 2166136261;
  const value = `${cardId}\u001f${items}`;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

class FakeNode {
  constructor(document, tagName) {
    this.document = document;
    this.tagName = tagName;
    this.children = [];
    this.parentNode = null;
    this.attributes = Object.create(null);
    this.listeners = Object.create(null);
    this.className = '';
    this.textContent = '';
    this.draggable = false;
    this.innerHTML = '';
    this.innerHTMLWrites = 0;
    this.classList = {
      add: () => {},
      remove: () => {},
    };
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === 'id') this.document.nodes[String(value)] = this;
  }

  getAttribute(name) {
    return Object.hasOwn(this.attributes, name) ? this.attributes[name] : null;
  }

  addEventListener(type, listener) {
    (this.listeners[type] ||= []).push(listener);
  }

  removeEventListener(type, listener) {
    this.listeners[type] = (this.listeners[type] || []).filter((item) => item !== listener);
  }

  appendChild(child) {
    if (child.parentNode) child.parentNode.removeChild(child);
    this.children.push(child);
    child.parentNode = this;
    return child;
  }

  insertBefore(child, before) {
    if (child.parentNode) child.parentNode.removeChild(child);
    const index = before ? this.children.indexOf(before) : -1;
    if (index < 0) this.children.push(child);
    else this.children.splice(index, 0, child);
    child.parentNode = this;
    return child;
  }

  removeChild(child) {
    const index = this.children.indexOf(child);
    if (index >= 0) this.children.splice(index, 1);
    child.parentNode = null;
    if (child.attributes.id && this.document.nodes[child.attributes.id] === child) {
      delete this.document.nodes[child.attributes.id];
    }
    return child;
  }

  get nextSibling() {
    if (!this.parentNode) return null;
    const index = this.parentNode.children.indexOf(this);
    return this.parentNode.children[index + 1] || null;
  }

  set innerHTML(value) {
    this._innerHTML = String(value);
    this.children = [];
    this.innerHTMLWrites = (this.innerHTMLWrites || 0) + 1;
  }

  get innerHTML() {
    return this._innerHTML || '';
  }
}

class FakeDocument {
  constructor() {
    this.nodes = Object.create(null);
    this.listeners = Object.create(null);
    this.readyState = 'complete';
    this.hidden = false;
    this.body = this.createElement('body');
  }

  createElement(tagName) {
    return new FakeNode(this, tagName);
  }

  getElementById(id) {
    return this.nodes[id] || null;
  }

  addEventListener(type, listener) {
    (this.listeners[type] ||= []).push(listener);
  }

  removeEventListener(type, listener) {
    this.listeners[type] = (this.listeners[type] || []).filter((item) => item !== listener);
  }

  dispatch(type) {
    for (const listener of [...(this.listeners[type] || [])]) listener();
  }
}

function makeContext() {
  const document = new FakeDocument();
  const intervals = new Set();
  const storage = new Map();
  const context = {
    document,
    console,
    CSS: { escape: (value) => String(value) },
    sessionStorage: {
      getItem: (key) => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key),
    },
    setInterval: (callback) => {
      const id = { callback };
      intervals.add(id);
      return id;
    },
    clearInterval: (id) => intervals.delete(id),
    window: null,
  };
  context.window = context;
  return { context, document, storage, intervals };
}

function addNode(document, id, attributes = {}) {
  const node = document.createElement('div');
  node.setAttribute('id', id);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  document.body.appendChild(node);
  return node;
}

function runMatching(script, fixture) {
  vm.runInNewContext(sharedScript, fixture.context);
  vm.runInNewContext(script, fixture.context);
}

function findNode(node, predicate) {
  if (predicate(node)) return node;
  for (const child of node.children) {
    const match = findNode(child, predicate);
    if (match) return match;
  }
  return null;
}

function frontFixture(cardId = 'card-1', itemsText = 'Category::One,,Two') {
  const fixture = makeContext();
  const cloze = addNode(fixture.document, 'cloze', { 'data-card': cardId });
  cloze.innerHTML = 'Question';
  const items = addNode(fixture.document, 'tf-items-raw');
  items.innerHTML = itemsText;
  addNode(fixture.document, 'at-field-question');
  addNode(fixture.document, 'at-field-items');
  return fixture;
}

function backFixture(cardId = 'card-1') {
  const fixture = makeContext();
  const cloze = addNode(fixture.document, 'cloze', { 'data-card': cardId });
  cloze.innerHTML = 'Question';
  const items = addNode(fixture.document, 'tf-items-solution-raw');
  items.innerHTML = 'Category::One,,Two';
  const root = addNode(fixture.document, 'tf-match-back');
  return { ...fixture, cloze, items, root };
}

const front = frontFixture();
runMatching(frontScript, front);
assert.equal(front.document.listeners.visibilitychange.length, 1);
assert.equal(front.intervals.size, 0, 'successful front mount must stop without polling');
assert.ok(front.document.getElementById('tf-match-root'));

runMatching(frontScript, front);
assert.equal(front.document.listeners.visibilitychange.length, 1, 'double evaluation must leave one listener');
assert.equal(front.intervals.size, 0, 'double evaluation must not create a retry timer');

const oldFrontCloze = front.document.getElementById('cloze');
const oldFrontItems = front.document.getElementById('tf-items-raw');
front.document.body.removeChild(oldFrontCloze);
front.document.body.removeChild(oldFrontItems);
const newFrontCloze = addNode(front.document, 'cloze', { 'data-card': 'card-1' });
newFrontCloze.innerHTML = 'Question replaced';
const newFrontItems = addNode(front.document, 'tf-items-raw');
newFrontItems.innerHTML = 'Category::One,,Two';
front.document.dispatch('visibilitychange');
assert.equal(front.intervals.size, 0, 'same-card DOM replacement should mount immediately');
assert.equal(front.context.Matching.front.autoMountController.state.lastClozeEl, newFrontCloze);

newFrontCloze.innerHTML = 'Question changed in place';
front.document.dispatch('visibilitychange');
assert.notEqual(front.context.Matching.front.autoMountController.state.lastMountSignature, null,
  'same-node content changes must update the mount signature');
const frontRootBeforeReveal = front.document.getElementById('tf-match-root');
newFrontCloze.innerHTML = 'Question with a revealed cloze';
front.document.dispatch('visibilitychange');
assert.equal(front.document.getElementById('tf-match-root'), frontRootBeforeReveal,
  'cloze visibility changes must not start a new matching session');

const clickFirstEmpty = frontFixture(
  'click-first-empty',
  'Alpha::A1,,A2\nBeta::B1,,B2\nGamma::G1,,G2',
);
clickFirstEmpty.storage.set('tf_match:index:v2:click-first-empty', JSON.stringify({
  id: 'first-empty-session',
  signature: payloadSignature('click-first-empty', 'Alpha::A1,,A2\nBeta::B1,,B2\nGamma::G1,,G2'),
}));
clickFirstEmpty.storage.set('tf_match:v2:first-empty-session', JSON.stringify({
  'Alpha::A1': 'Beta',
  'Beta::B1': 'Beta',
  'Gamma::G1': 'Gamma',
}));
runMatching(frontScript, clickFirstEmpty);
const firstEmptyChip = findNode(
  clickFirstEmpty.document.getElementById('tf-match-root'),
  (node) => node.getAttribute('data-id') === 'Alpha::A2',
);
firstEmptyChip.listeners.click[0]();
const firstEmptyPlacement = JSON.parse(clickFirstEmpty.storage.get('tf_match:v2:first-empty-session'));
assert.equal(firstEmptyPlacement['Alpha::A2'], 'Alpha',
  'click must choose the first empty category before considering item counts');

const clickFewest = frontFixture(
  'click-fewest',
  'Alpha::A1,,A2\nBeta::B1,,B2\nGamma::G1,,G2',
);
clickFewest.storage.set('tf_match:index:v2:click-fewest', JSON.stringify({
  id: 'fewest-session',
  signature: payloadSignature('click-fewest', 'Alpha::A1,,A2\nBeta::B1,,B2\nGamma::G1,,G2'),
}));
clickFewest.storage.set('tf_match:v2:fewest-session', JSON.stringify({
  'Alpha::A1': 'Alpha',
  'Beta::B1': 'Beta',
  'Beta::B2': 'Beta',
  'Gamma::G1': 'Gamma',
}));
runMatching(frontScript, clickFewest);
const fewestChip = findNode(
  clickFewest.document.getElementById('tf-match-root'),
  (node) => node.getAttribute('data-id') === 'Alpha::A2',
);
fewestChip.listeners.click[0]();
const fewestPlacement = JSON.parse(clickFewest.storage.get('tf_match:v2:fewest-session'));
assert.equal(fewestPlacement['Alpha::A2'], 'Alpha',
  'click must choose the fewest-item category and preserve original-order ties');

// A duplicate item ID still contributes once per source occurrence; a
// repeated category name still maps to its first index (legacy click rules).
for (const [label, items, assignments, target, expected] of [
  ['duplicate-items', 'Alpha::A1,,A1,,A2\nBeta::B1,,B2\nGamma::G1,,G2',
    { 'Alpha::A1':'Alpha', 'Beta::B1':'Beta', 'Gamma::G1':'Gamma' }, 'Alpha::A2', 'Beta'],
  ['duplicate-categories', 'Alpha::A1,,A2\nBeta::B1,,B2\nAlpha::A3',
    { 'Alpha::A1':'Alpha', 'Beta::B1':'Beta' }, 'Beta::B2', 'Alpha'],
]) {
  const fixture = frontFixture(label, items);
  fixture.storage.set('tf_match:index:v2:'+label, JSON.stringify({ id:label, signature:payloadSignature(label,items) }));
  fixture.storage.set('tf_match:v2:'+label, JSON.stringify(assignments));
  runMatching(frontScript,fixture);
  const chip = findNode(fixture.document.getElementById('tf-match-root'), node=>node.getAttribute('data-id')===target);
  chip.listeners.click[0]();
  assert.equal(JSON.parse(fixture.storage.get('tf_match:v2:'+label))[target],expected,label);
}

const back = backFixture();
const backSessionId = 'test-session';
back.storage.set('tf_match:index:v2:card-1', JSON.stringify({
  id: backSessionId,
  signature: payloadSignature('card-1', 'Category::One,,Two')
}));
back.storage.set(`tf_match:v2:${backSessionId}`, JSON.stringify({ 'Category::One': 'Category' }));
runMatching(backScript, back);
assert.equal(back.storage.size, 0, 'back placement must be consumed once');
const firstBackWriteCount = back.root.innerHTMLWrites;
runMatching(backScript, back);
assert.equal(back.root.innerHTMLWrites, firstBackWriteCount, 'double evaluation must not consume placement twice');
assert.equal(back.document.listeners.visibilitychange.length, 1);
assert.equal(back.intervals.size, 0);
back.cloze.innerHTML = 'Question with a revealed cloze';
back.document.dispatch('visibilitychange');
assert.equal(back.root.innerHTMLWrites, firstBackWriteCount,
  'back-side cloze visibility changes must preserve the consumed placement result');

const oldBackRoot = back.root;
back.document.body.removeChild(oldBackRoot);
const newBackRoot = addNode(back.document, 'tf-match-back');
back.document.dispatch('visibilitychange');
assert.ok(newBackRoot.innerHTMLWrites > 0, 'same-card root replacement must remount');

console.log('Matching auto-mount lifecycle tests passed');
