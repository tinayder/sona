const NS = "http://www.w3.org/2000/svg";
const R = 20;

const state = {
    oneIndexed: true,
    compress: true,
    n: 6,
    steps: [],
    stepIdx: 0
};

const svg = document.getElementById("graph-canvas");
const sizeInput = document.getElementById("dsu-size");
const opInput = document.getElementById("dsu-input");
const btnPrev = document.getElementById("btn-prev");
const btnNext = document.getElementById("btn-next");
const btnReset = document.getElementById("btn-reset");
const [opBox, parentBox, sizeBox] = [
    document.getElementById("op-box"),
    document.getElementById("parent-box"),
    document.getElementById("size-box")
];

function el(tag, attrs = {}) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
}

function initDefs() {
    const defs = el("defs");
    const addMarker = (id, color) => {
        const m = el("marker", {
            id, viewBox: "0 0 10 10", refX: 10, refY: 5,
            markerWidth: 6, markerHeight: 6, orient: "auto-start-reverse"
        });
        m.appendChild(el("path", { d: "M 0 1 L 10 5 L 0 9 z", fill: color }));
        defs.appendChild(m);
    };
    addMarker("arrow", "#52525b");
    addMarker("arrow-active", "#eab308");
    addMarker("arrow-compressed", "#3b82f6");
    svg.appendChild(defs);
}

function buildDSUSteps() {
    state.steps = [];
    state.stepIdx = 0;

    const start = state.oneIndexed ? 1 : 0;
    const end = start + state.n - 1;
    const ids = Array.from({ length: state.n }, (_, i) => start + i);

    const parent = new Map(ids.map(id => [id, id]));
    const sz = new Map(ids.map(id => [id, 1]));

    const snap = (opText, activeNodes = [], activeEdges = [], compressedEdges = []) => {
        state.steps.push({
            opText,
            parent: new Map(parent),
            sz: new Map(sz),
            activeNodes: new Set(activeNodes),
            activeEdges: new Set(activeEdges),
            compressedEdges: new Set(compressedEdges)
        });
    };

    const valid = x => Number.isInteger(x) && x >= start && x <= end;

    function find(x, label) {
        const path = [];
        let cur = x;
        while (cur !== parent.get(cur)) {
            path.push(cur);
            snap(label, [cur], [`${cur}-${parent.get(cur)}`]);
            cur = parent.get(cur);
        }
        snap(label, [cur]);

        if (state.compress && path.length > 1) {
            const compressed = [];
            for (const v of path) {
                if (parent.get(v) !== cur) {
                    parent.set(v, cur);
                    compressed.push(`${v}-${cur}`);
                }
            }
            if (compressed.length) snap(`${label} (compress)`, path, [], compressed);
        }
        return cur;
    }

    snap("Init");

    const text = opInput.value.trim() || opInput.placeholder.trim();
    for (const raw of text.split("\n")) {
        const parts = raw.trim().toLowerCase().split(/\s+/);
        const cmd = parts[0];
        const a = Number(parts[1]);
        const b = Number(parts[2]);

        if ((cmd === "find" || cmd === "f") && valid(a)) {
            find(a, `find(${a})`);
        } else if ((cmd === "union" || cmd === "u" || cmd === "merge") && valid(a) && valid(b)) {
            const label = `union(${a}, ${b})`;
            let ra = find(a, label);
            let rb = find(b, label);
            if (ra !== rb) {
                if (sz.get(ra) < sz.get(rb)) [ra, rb] = [rb, ra];
                parent.set(rb, ra);
                sz.set(ra, sz.get(ra) + sz.get(rb));
                snap(label, [ra, rb], [`${rb}-${ra}`]);
            } else {
                snap(`${label} (same set)`, [ra]);
            }
        }
    }

    snap("Done");
}

function layoutTree(parentMap) {
    const ids = [...parentMap.keys()];
    const children = new Map(ids.map(id => [id, []]));
    const roots = [];

    for (const [v, p] of parentMap.entries()) {
        if (v === p) roots.push(v);
        else children.get(p).push(v);
    }

    const pos = new Map();
    const { width, height } = svg.getBoundingClientRect();
    const w = width || 800;
    const h = height || 600;

    function subtreeWidth(u) {
        const ch = children.get(u);
        if (!ch.length) return 1;
        return ch.reduce((acc, c) => acc + subtreeWidth(c), 0);
    }

    const totalLeaves = roots.reduce((acc, r) => acc + subtreeWidth(r), 0);
    const stepX = Math.min(90, (w - 80) / Math.max(1, totalLeaves));
    const startX = (w - stepX * (totalLeaves - 1)) / 2;

    let cursor = 0;
    function assign(u, depth) {
        const ch = children.get(u);
        if (!ch.length) {
            pos.set(u, { x: startX + cursor * stepX, y: 80 + depth * 85 });
            cursor++;
        } else {
            for (const c of ch) assign(c, depth + 1);
            const first = pos.get(ch[0]).x;
            const last = pos.get(ch[ch.length - 1]).x;
            pos.set(u, { x: (first + last) / 2, y: 80 + depth * 85 });
        }
    }

    for (const r of roots) assign(r, 0);
    return pos;
}


function render() {
    svg.querySelectorAll(":scope > :not(defs)").forEach(n => n.remove());
    const step = state.steps[state.stepIdx];
    if (!step) return;

    const pos = layoutTree(step.parent);

    for (const [v, p] of step.parent.entries()) {
        if (v === p) continue;
        const uPos = pos.get(v);
        const pPos = pos.get(p);
        const dist = Math.hypot(pPos.x - uPos.x, pPos.y - uPos.y);
        if (!dist) continue;

        const ux = (pPos.x - uPos.x) / dist;
        const uy = (pPos.y - uPos.y) / dist;
        const key = `${v}-${p}`;

        const isActive = step.activeEdges.has(key);
        const isComp = step.compressedEdges.has(key);

        const line = el("line", {
            class: `edge${isActive ? " active" : isComp ? " compressed" : ""}`,
            x1: uPos.x + ux * R,
            y1: uPos.y + uy * R,
            x2: pPos.x - ux * (R + 3),
            y2: pPos.y - uy * (R + 3),
            "marker-end": `url(#${isActive ? "arrow-active" : isComp ? "arrow-compressed" : "arrow"})`
        });
        svg.appendChild(line);
    }

    for (const [id, { x, y }] of pos.entries()) {
        const g = el("g", { transform: `translate(${x}, ${y})` });
        const isCurrent = step.activeNodes.has(id);
        const isRoot = step.parent.get(id) === id;

        const circle = el("circle", {
            class: `node-circle${isCurrent ? " current" : isRoot ? " root" : ""}`,
            r: R
        });
        const text = el("text", { class: "node-label" });
        text.textContent = id;

        g.append(circle, text);
        svg.appendChild(g);
    }

    opBox.textContent = step.opText;
    parentBox.textContent = [...step.parent.entries()].map(([k, p]) => `${k}: ${p}`).join("\n");
    sizeBox.textContent = [...step.sz.entries()]
        .filter(([k]) => step.parent.get(k) === k)
        .map(([k, s]) => `root ${k}: ${s}`)
        .join("\n");
}

const rebuild = () => {
    state.n = Math.max(1, Math.min(20, Number(sizeInput.value) || 6));
    buildDSUSteps();
    render();
};

const stepPrev = () => { if (state.stepIdx > 0) { state.stepIdx--; render(); } };
const stepNext = () => { if (state.stepIdx < state.steps.length - 1) { state.stepIdx++; render(); } };

btnPrev.addEventListener("click", stepPrev);
btnNext.addEventListener("click", stepNext);
btnReset.addEventListener("click", () => { state.stepIdx = 0; render(); });

window.addEventListener("keydown", e => {
    if (document.activeElement === opInput || document.activeElement === sizeInput) return;
    if (e.key === "ArrowLeft") stepPrev();
    if (e.key === "ArrowRight") stepNext();
});


const [idxGroup, compGroup] = document.querySelectorAll(".toggle-group");

idxGroup.querySelectorAll("button").forEach((btn, i) => {
    btn.addEventListener("click", () => {
        idxGroup.querySelectorAll("button").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        state.oneIndexed = i === 1;
        rebuild();
    });
});

compGroup.querySelectorAll("button").forEach((btn, i) => {
    btn.addEventListener("click", () => {
        compGroup.querySelectorAll("button").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        state.compress = i === 0;
        rebuild();
    });
});

sizeInput.addEventListener("input", rebuild);
opInput.addEventListener("input", rebuild);
window.addEventListener("resize", render);

initDefs();
rebuild();
