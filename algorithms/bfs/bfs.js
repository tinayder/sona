const NS = "http://www.w3.org/2000/svg";
const R = 20;

const state = {
    directed: true,
    oneIndexed: true,
    nodes: new Map(),
    edges: [],
    steps: [],
    stepIdx: 0
};

const svg = document.getElementById("graph-canvas");
const input = document.getElementById("graph-input");
const btnPrev = document.getElementById("btn-prev");
const btnNext = document.getElementById("btn-next");
const btnReset = document.getElementById("btn-reset");
const [queueBox, visitedBox, distBox] = [
    document.getElementById("queue-box"),
    document.getElementById("visited-box"),
    document.getElementById("dist-box")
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
        m.appendChild(el("path", {d: "M 0 1 L 10 5 L 0 9 z", fill: color}));
        defs.appendChild(m);
    };
    addMarker("arrow", "#52525b");
    addMarker("arrow-active", "#eab308");
    addMarker("arrow-tree", "#3b82f6");
    svg.appendChild(defs);
}

function parseGraph() {
    const text = input.value.trim() || input.placeholder.trim();
    const min = state.oneIndexed ? 1 : 0;
    const ids = new Set();
    const edges = [];

    for (const line of text.split("\n")) {
        const [u, v] = line.trim().split(/\s+/).map(Number);
        if (Number.isInteger(u) && Number.isInteger(v) && u >= min && v >= min) {
            ids.add(u);
            ids.add(v);
            edges.push({from: u, to: v});
        }
    }

    for (const id of state.nodes.keys()) {
        if (!ids.has(id)) state.nodes.delete(id);
    }

    const {width, height} = svg.getBoundingClientRect();
    const cx = width / 2 || 400;
    const cy = height / 2 || 300;
    const radius = Math.min(cx, cy) * 0.55;
    const sorted = [...ids].sort((a, b) => a - b);

    sorted.forEach((id, i) => {
        if (!state.nodes.has(id)) {
            const angle = (2 * Math.PI * i) / sorted.length - Math.PI / 2;
            state.nodes.set(id, {
                id,
                x: cx + radius * Math.cos(angle),
                y: cy + radius * Math.sin(angle)
            });
        }
    });

    state.edges = edges;
    buildBFSSteps();
    render();
}

function buildBFSSteps() {
    state.steps = [];
    state.stepIdx = 0;
    if (!state.nodes.size) return;

    const adj = new Map([...state.nodes.keys()].map(id => [id, []]));
    for (const {from, to} of state.edges) {
        adj.get(from).push(to);
        if (!state.directed) adj.get(to).push(from);
    }
    for (const list of adj.values()) list.sort((a, b) => a - b);

    const sortedNodes = [...state.nodes.keys()].sort((a, b) => a - b);
    const visited = new Set();
    const queue = [];
    const dist = new Map();
    const treeEdges = new Set();

    const snap = (current = null, activeEdge = null) => {
        state.steps.push({
            current,
            activeEdge,
            visited: new Set(visited),
            queue: [...queue],
            dist: new Map(dist),
            treeEdges: new Set(treeEdges)
        });
    };

    snap();

    for (const start of sortedNodes) {
        if (visited.has(start)) continue;

        visited.add(start);
        dist.set(start, 0);
        queue.push(start);
        snap(start);

        while (queue.length) {
            const u = queue.shift();
            snap(u);

            for (const v of adj.get(u)) {
                const key = `${u}-${v}`;
                if (!visited.has(v)) {
                    visited.add(v);
                    dist.set(v, dist.get(u) + 1);
                    queue.push(v);
                    treeEdges.add(key);
                    if (!state.directed) treeEdges.add(`${v}-${u}`);
                    snap(u, key);
                } else {
                    snap(u, key);
                }
            }
        }
    }

    snap();
}

function render() {
    svg.querySelectorAll(":scope > :not(defs)").forEach(n => n.remove());
    const step = state.steps[state.stepIdx] || {
        current: null, activeEdge: null, visited: new Set(),
        queue: [], dist: new Map(), treeEdges: new Set()
    };

    for (const {from, to} of state.edges) {
        const u = state.nodes.get(from);
        const v = state.nodes.get(to);
        if (!u || !v || u === v) continue;

        const dist = Math.hypot(v.x - u.x, v.y - u.y);
        if (!dist) continue;

        const ux = (v.x - u.x) / dist;
        const uy = (v.y - u.y) / dist;
        const pad = R + (state.directed ? 3 : 0);

        const isActive = step.activeEdge === `${from}-${to}` || (!state.directed && step.activeEdge === `${to}-${from}`);
        const isTree = step.treeEdges.has(`${from}-${to}`);

        const line = el("line", {
            class: `edge${isActive ? " active" : isTree ? " tree" : ""}`,
            x1: u.x + ux * R,
            y1: u.y + uy * R,
            x2: v.x - ux * pad,
            y2: v.y - uy * pad
        });

        if (state.directed) {
            const marker = isActive ? "arrow-active" : isTree ? "arrow-tree" : "arrow";
            line.setAttribute("marker-end", `url(#${marker})`);
        }
        svg.appendChild(line);
    }

    for (const node of state.nodes.values()) {
        const g = el("g", {class: "node-group", transform: `translate(${node.x}, ${node.y})`});
        const isCurrent = step.current === node.id;
        const isVisited = step.visited.has(node.id);

        const circle = el("circle", {
            class: `node-circle${isCurrent ? " current" : isVisited ? " visited" : ""}`,
            r: R
        });
        const text = el("text", {class: "node-label"});
        text.textContent = node.id;

        g.append(circle, text);
        enableDrag(g, node);
        svg.appendChild(g);
    }

    queueBox.textContent = step.queue.length ? `[ ${step.queue.join(", ")} ]` : "Empty";
    visitedBox.textContent = step.visited.size ? `{ ${[...step.visited].join(", ")} }` : "Empty";
    distBox.textContent = step.dist.size
        ? [...step.dist.entries()].map(([k, d]) => `${k}: ${d}`).join("\n")
        : "Empty";

    btnPrev.disabled = state.stepIdx === 0;
    btnNext.disabled = state.stepIdx >= state.steps.length - 1;
}

function enableDrag(g, node) {
    let dragging = false;
    g.addEventListener("mousedown", () => {
        dragging = true;
    });
    window.addEventListener("mousemove", e => {
        if (!dragging) return;
        const {left, top, width, height} = svg.getBoundingClientRect();
        node.x = Math.max(R, Math.min(width - R, e.clientX - left));
        node.y = Math.max(R, Math.min(height - R, e.clientY - top));
        render();
    });
    window.addEventListener("mouseup", () => {
        dragging = false;
    });
}

const stepPrev = () => {
    if (state.stepIdx > 0) {
        state.stepIdx--;
        render();
    }
};

const stepNext = () => {
    if (state.stepIdx < state.steps.length - 1) {
        state.stepIdx++;
        render();
    }
};

btnPrev.addEventListener("click", stepPrev);
btnNext.addEventListener("click", stepNext);
btnReset.addEventListener("click", () => {
    state.stepIdx = 0;
    render();
});

window.addEventListener("keydown", e => {
    if (document.activeElement === input) return;
    if (e.key === "ArrowLeft") stepPrev();
    if (e.key === "ArrowRight") stepNext();
});

const [dirGroup, idxGroup] = document.querySelectorAll(".toggle-group");

dirGroup.querySelectorAll("button").forEach((btn, i) => {
    btn.addEventListener("click", () => {
        dirGroup.querySelectorAll("button").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        state.directed = i === 0;
        buildBFSSteps();
        render();
    });
});

idxGroup.querySelectorAll("button").forEach((btn, i) => {
    btn.addEventListener("click", () => {
        idxGroup.querySelectorAll("button").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        state.oneIndexed = i === 1;
        state.nodes.clear();
        parseGraph();
    });
});

input.addEventListener("input", parseGraph);

initDefs();
parseGraph();
