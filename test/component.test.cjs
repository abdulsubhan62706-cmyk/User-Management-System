const test = require('node:test');
const assert = require('node:assert/strict');
const React = require('react');
const { JSDOM } = require('jsdom');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('modal exposes its name, renders its content and handles close and Escape', async t => {
    const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
    global.window = dom.window;
    global.document = dom.window.document;

    if (!dom.window.HTMLDialogElement.prototype.showModal) {
        dom.window.HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
    }
    const { render, fireEvent, cleanup, within } = require('@testing-library/react');
    t.after(() => { cleanup(); dom.window.close(); delete global.window; delete global.document; });
    const { transformWithOxc } = await import('vite');
    const filename = path.join(__dirname, '../frontend/Modal.jsx');
    const { code } = await transformWithOxc(readFileSync(filename, 'utf8'), filename, {
        jsx: { runtime: 'automatic' }
    });
    const imports = code.replace(/from "([^"]+)"/g, (_, specifier) => 'from ' + JSON.stringify(pathToFileURL(require.resolve(specifier)).href));
    const { Modal } = await import('data:text/javascript;base64,' + Buffer.from(imports).toString('base64'));
    const onClose = t.mock.fn();
    const view = render(React.createElement(Modal, { title: 'Confirm action', onClose }, React.createElement('p', null, 'Proceed with this action?')));
    const dialog = view.getByRole('dialog', { name: 'Confirm action' });
    assert.ok(within(dialog).getByText('Proceed with this action?'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close dialog' }));
    const cancel = new dom.window.Event('cancel', { cancelable: true });
    fireEvent(dialog, cancel);
    assert.equal(cancel.defaultPrevented, true);
    assert.equal(onClose.mock.callCount(), 2);
});
