const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const script = readFileSync(require.resolve('./content.js'), 'utf8');
let nextJobId = 1385390;

function job(status) {
    let clicks = 0;
    const href = `/strikingly/Bobcat/-/jobs/${++nextJobId}`;
    return {
        get clicks() { return clicks; },
        querySelector(selector) {
            if (selector === '.ci-status-icon-failed') return status === 'failed' ? {} : null;
            if (selector === 'button.play') return status === 'running' ? null : { click() { clicks += 1; } };
            if (selector === '.js-pipeline-graph-job-link') return { getAttribute() { return href; } };
            throw new Error(`Unexpected selector: ${selector}`);
        }
    };
}

function page({ pathname = '/strikingly/Bobcat/merge_requests/33987', expanded = false, initialJobs = [] } = {}) {
    const timers = [];
    const observers = [];
    const list = {
        isConnected: true,
        jobs: initialJobs,
        querySelectorAll(selector) {
            assert.equal(selector, '.ci-job-component');
            return this.jobs;
        }
    };
    const dropdown = {
        querySelector(selector) {
            assert.equal(selector, '.js-builds-dropdown-list');
            return list;
        }
    };
    const stageDropdown = {
        isConnected: true,
        expanded,
        clicks: 0,
        closest(selector) {
            assert.equal(selector, '.dropdown');
            return dropdown;
        },
        getAttribute(name) {
            assert.equal(name, 'aria-expanded');
            return this.expanded ? 'true' : 'false';
        },
        click() {
            this.clicks += 1;
            this.expanded = true;
        }
    };
    const pipeline = { href: '/strikingly/Bobcat/pipelines/215484', getAttribute() { return this.href; } };
    const target = {
        children: [],
        appendChild(child) { this.children.push(child); },
        querySelector(selector) {
            if (selector === '[data-strk-retry-failed]') return this.children.find((child) => child.dataset.strkRetryFailed);
            if (selector === '.pipeline-id') return pipeline;
            throw new Error(`Unexpected selector: ${selector}`);
        }
    };
    const document = {
        querySelector(selector) {
            assert.equal(selector, '.mr-widget-heading > .media > .media-body');
            return target;
        },
        getElementById(id) {
            assert.equal(id, 'stageDropdown');
            return stageDropdown;
        },
        createElement() { return element(); },
        createElementNS() { return element(); }
    };
    const context = {
        window: { location: { pathname } },
        document,
        MutationObserver: class {
            constructor(callback) { this.callback = callback; observers.push(this); }
            observe() { this.connected = true; }
            disconnect() { this.connected = false; }
        },
        setTimeout(callback) {
            const timer = { callback, canceled: false };
            timers.push(timer);
            return timer;
        },
        clearTimeout(timer) { timer.canceled = true; }
    };
    runInNewContext(script, context);
    return {
        button: target.children[0]?.children[0],
        context,
        list,
        pipeline,
        stageDropdown,
        target,
        notify() { observers.filter((observer) => observer.connected).forEach((observer) => observer.callback()); },
        expire() { timers.filter((timer) => !timer.canceled).forEach((timer) => timer.callback()); }
    };
}

function element() {
    return {
        children: [],
        dataset: {},
        style: {},
        classList: { add() {} },
        appendChild(child) { this.children.push(child); },
        setAttribute() {},
        setAttributeNS() {},
        addEventListener(name, listener) { this[`on${name}`] = listener; },
        click() { if (!this.disabled) this.onclick?.(); }
    };
}

test('only numeric merge-request detail pages receive one button', () => {
    for (const pathname of ['/strikingly/Bobcat/merge_requests/new', '/strikingly/Bobcat/merge_requests/33987/diffs', '/other']) {
        assert.equal(page({ pathname }).button, undefined);
    }
    const mr = page({ pathname: '/strikingly/Bobcat/merge_requests/33987/' });
    runInNewContext(script, mr.context);
    assert.equal(mr.target.children.length, 1);
});

test('waits for the dropdown to populate, then retries only failed jobs once', () => {
    const mr = page();
    const failed = job('failed');
    const passed = job('passed');
    const running = job('running');
    mr.button.click();
    mr.button.click();
    assert.equal(mr.stageDropdown.clicks, 1);
    assert.equal(mr.button.disabled, true);
    mr.list.jobs = [failed, passed, running];
    mr.notify();
    mr.notify();
    assert.equal(failed.clicks, 1);
    assert.equal(passed.clicks, 0);
    assert.equal(running.clicks, 0);
    assert.equal(mr.button.disabled, false);
    mr.button.click();
    assert.equal(failed.clicks, 1);
});

test('does not close an already-open dropdown or retry jobs from another pipeline', () => {
    const failed = job('failed');
    const openMr = page({ expanded: true, initialJobs: [failed] });
    openMr.button.click();
    assert.equal(openMr.stageDropdown.clicks, 0);
    assert.equal(failed.clicks, 1);

    const oldJob = job('failed');
    const changedMr = page();
    changedMr.button.click();
    changedMr.pipeline.href = '/strikingly/Bobcat/pipelines/215494';
    changedMr.list.jobs = [oldJob];
    changedMr.notify();
    assert.equal(oldJob.clicks, 0);
});

test('an empty dropdown times out without triggering a retry', () => {
    const mr = page();
    mr.button.click();
    mr.expire();
    assert.equal(mr.button.disabled, false);
});
