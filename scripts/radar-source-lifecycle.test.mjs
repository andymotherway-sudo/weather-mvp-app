import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import Reconciler from 'react-reconciler';

const source = fs.readFileSync(new URL('../components/maps/RadarRasterSources.tsx', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
const mounts = [], unmounts = [];
function Source(props) {
  React.useEffect(() => { mounts.push(props.id); return () => unmounts.push(props.id); }, [props.id]);
  return React.createElement('source', props, props.children);
}
const exports = {};
vm.runInNewContext(code, { exports, require: name => name === 'react' ? React : { RasterSource: Source, RasterLayer: 'layer' } });
const { RadarRasterSources, radarRasterEntries, radarTemplateKey } = exports;
const noop = () => {};
const context = {};
const renderer = Reconciler({
  supportsMutation: true, supportsPersistence: false, isPrimaryRenderer: false,
  getRootHostContext: () => context, getChildHostContext: () => context,
  getPublicInstance: instance => instance, prepareForCommit: () => null, resetAfterCommit: noop,
  createInstance: (type, props) => ({ type, props, children: [] }), createTextInstance: text => ({ text }),
  appendInitialChild: (parent, child) => parent.children.push(child), finalizeInitialChildren: () => false,
  shouldSetTextContent: () => false, appendChild: (parent, child) => parent.children.push(child),
  appendChildToContainer: (parent, child) => parent.children.push(child),
  removeChild: (parent, child) => parent.children.splice(parent.children.indexOf(child), 1),
  removeChildFromContainer: (parent, child) => parent.children.splice(parent.children.indexOf(child), 1),
  insertBefore: (parent, child, before) => parent.children.splice(parent.children.indexOf(before), 0, child),
  insertInContainerBefore: (parent, child, before) => parent.children.splice(parent.children.indexOf(before), 0, child),
  commitUpdate: (instance, type, oldProps, newProps) => { instance.props = newProps; },
  commitTextUpdate: (instance, oldText, text) => { instance.text = text; },
  resetTextContent: noop, clearContainer: parent => { parent.children = []; }, detachDeletedInstance: noop,
  scheduleTimeout: setTimeout, cancelTimeout: clearTimeout, noTimeout: -1,
  getCurrentUpdatePriority: () => 32, setCurrentUpdatePriority: noop, resolveUpdatePriority: () => 32,
  maySuspendCommit: () => false, preloadInstance: () => true, startSuspendingCommit: noop,
  suspendInstance: noop, waitForCommitToBeReady: () => null,
  NotPendingTransition: null, HostTransitionContext: React.createContext(null),
  resetFormInstance: noop, requestPostPaintCallback: noop,
});
function renderRoot() {
  const container = { children: [] };
  const fail = error => { throw error; };
  const root = renderer.createContainer(container, 0, null, false, null, '', fail, fail, fail, null);
  return element => { renderer.updateContainerSync(element, root, null, null); renderer.flushSyncWork(); renderer.flushPassiveEffects(); return container; };
}
const props = { belowLayerID: 'No access road outline', templates: ['A'], opacities: [0.8], warmTemplates: ['B'], requestMaxZ: 14, layerMaxZ: 24, rasterStyle: opacity => ({ rasterOpacity: opacity }) };

test('preloaded source survives promotion, playback wrap, and demotion without native remount', () => {
  mounts.length = unmounts.length = 0;
  const render = renderRoot();
  render(React.createElement(RadarRasterSources, props));
  const before = mounts.length;
  const container = render(React.createElement(RadarRasterSources, { ...props, templates: ['B'], warmTemplates: ['A'] }));
  assert.ok(container.children.every(child => child.children[0].props.belowLayerID === 'No access road outline'));
  assert.equal(mounts.length, before);
  assert.equal(unmounts.length, 0);
  assert.equal(container.children.find(child => child.props.id === `radar-src-${radarTemplateKey('B')}`).children[0].props.style.rasterOpacity, 0.8);
  render(React.createElement(RadarRasterSources, props));
  assert.equal(unmounts.length, 0);
  render(null);
});

test('previous split-list renderer reproduces source remount on promotion', () => {
  function Old({ templates, warmTemplates }) {
    return React.createElement(React.Fragment, null,
      warmTemplates.map(id => React.createElement(Source, { key: id, id })),
      templates.map(id => React.createElement(Source, { key: id, id })));
  }
  mounts.length = unmounts.length = 0;
  const render = renderRoot(); render(React.createElement(Old, props));
  render(React.createElement(Old, { templates: ['B'], warmTemplates: ['A'] }));
  assert.ok(unmounts.includes('B'));
  assert.equal(mounts.filter(id => id === 'B').length, 2);
  render(null);
});

test('product replacement removes old sources and active entries override duplicate preload entries', () => {
  const entries = radarRasterEntries(['echo', 'echo', null], [0.7, 0.4, 1], ['echo', 'next']);
  assert.equal(entries.length, 2);
  assert.equal(entries.find(entry => entry.template === 'echo').opacity, 0.7);
  mounts.length = unmounts.length = 0;
  const render = renderRoot(); render(React.createElement(RadarRasterSources, props));
  const container = render(React.createElement(RadarRasterSources, { ...props, templates: ['echo'], warmTemplates: ['echo-next'] }));
  assert.equal(container.children.length, 2);
  assert.ok(unmounts.includes(`radar-src-${radarTemplateKey('A')}`));
  assert.ok(!container.children.some(child => child.props.id === `radar-src-${radarTemplateKey('A')}`));
  render(null);
});

test('initial render holds playback, ignores previous products, and bounds the wait', () => {
  const hookSource = fs.readFileSync(new URL('../app/lib/maps/radar/useInitialRadarRender.ts', import.meta.url), 'utf8');
  const hookCode = ts.transpileModule(hookSource, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
  const hookExports = {}, timers = new Map();
  let id = 0, result;
  vm.runInNewContext(hookCode, { exports: hookExports, require: () => React,
    setTimeout: fn => { timers.set(++id, fn); return id; }, clearTimeout: key => timers.delete(key) });
  function Probe({ context }) { result = hookExports.useInitialRadarRender(context); return null; }
  const render = renderRoot();
  const update = context => { render(React.createElement(Probe, { context })); render(React.createElement(Probe, { context })); };
  update('tops');
  assert.equal(result.holdPlayback, true);
  const oldCompletion = result.onMapRendered;
  result.onMapRendered(); update('tops');
  assert.equal(result.waiting, false);
  update('rain'); oldCompletion(); update('rain');
  assert.equal(result.holdPlayback, true);
  for (const timer of timers.values()) timer();
  update('rain');
  assert.equal(result.holdPlayback, false);
  assert.equal(result.slow, true);
  assert.equal(result.waiting, true);
  result.onMapRendered(); update('rain');
  assert.equal(result.slow, false);
  update(null);
  assert.equal(result.waiting, false);
  assert.equal(timers.size, 0);
  update('rain');
  assert.equal(result.holdPlayback, true);
  render(null);
});
