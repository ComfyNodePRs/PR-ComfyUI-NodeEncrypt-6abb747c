import { app } from "../../scripts/app.js";

const ENCRYPTED_PREFIX = "__ENCRYPTED__:";

async function deriveKey(password, salt) {
  const km = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, km, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

async function encryptData(password, data) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(data)));
  const out = new Uint8Array(salt.length + iv.length + ct.byteLength);
  out.set(salt, 0); out.set(iv, salt.length); out.set(new Uint8Array(ct), salt.length + iv.length);
  return btoa(String.fromCharCode(...out));
}

async function decryptData(password, encoded) {
  const raw = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  const key = await deriveKey(password, raw.slice(0, 16));
  const dec = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(16, 28) }, key, raw.slice(28));
  return JSON.parse(new TextDecoder().decode(dec));
}

function getWidgetValues(node) {
  if (node.widgets?.length) return node.widgets.map(w => w.value);
  return node.widgets_values ? [...node.widgets_values] : [];
}

function setWidgetValues(node, values) {
  if (node.widgets?.length) {
    for (let i = 0; i < node.widgets.length && i < values.length; i++)
      node.widgets[i].value = values[i];
  }
  node.widgets_values = [...values];
}

/* ---- Overlay container ---- */
function getOverlayParent() {
  return app.canvas?.canvas?.parentElement || document.body;
}

/* ---- Node overlay management ---- */
const overlays = new Map();

function createOverlay(node) {
  removeOverlay(node);
  const el = document.createElement("div");
  el.id = `ne-overlay-${node.id}`;
  el.style.cssText = `position:absolute;pointer-events:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#111122;border-radius:8px;border:2px solid #FFD700;color:white;font-family:Arial,sans-serif;overflow:hidden;cursor:default`;
  el.innerHTML = `<span style="font-size:28px;line-height:1">🔒</span><span style="font-size:13px;font-weight:bold;margin-top:4px">ENCRYPTED</span><span style="font-size:9px;margin-top:2px;opacity:0.6">right-click to decrypt</span>`;
  let menuVisible = false;
  el.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (menuVisible) return;
    menuVisible = true;
    const menu = document.createElement("div");
    menu.style.cssText = `position:fixed;z-index:9999;background:#2a2a2a;border:1px solid #555;border-radius:6px;padding:4px 0;font:13px Arial,sans-serif;color:white;box-shadow:0 4px 12px rgba(0,0,0,0.5)`;
    menu.style.left = e.clientX + "px";
    menu.style.top = e.clientY + "px";

    function item(text, fn) {
      const d = document.createElement("div");
      d.textContent = text;
      d.style.cssText = "padding:6px 20px;cursor:pointer";
      d.addEventListener("mouseenter", () => d.style.background = "#3a3a3a");
      d.addEventListener("mouseleave", () => d.style.background = "");
      d.addEventListener("click", () => { menu.remove(); menuVisible = false; fn(); });
      menu.appendChild(d);
    }

    item("🔓  Decrypt Node", () => promptDecrypt(node));

    document.body.appendChild(menu);
    const close = (ev) => { if (!menu.contains(ev.target) && ev.target !== el) { menu.remove(); menuVisible = false; document.removeEventListener("mousedown", close); } };
    setTimeout(() => document.addEventListener("mousedown", close), 0);
  });
  getOverlayParent().appendChild(el);
  overlays.set(node.id, el);
  return el;
}

function removeOverlay(node) {
  const old = overlays.get(node.id);
  if (old) { old.remove(); overlays.delete(node.id); }
}

function repositionOverlay(node) {
  const el = overlays.get(node.id);
  if (!el || !app.canvas?.canvas) return;
  const scale = app.canvas.ds.scale;
  const ox = app.canvas.ds.offset[0];
  const oy = app.canvas.ds.offset[1];
  const titleH = LiteGraph.NODE_TITLE_HEIGHT || 30;
  el.style.left = ((node.pos[0] + ox) * scale) + "px";
  el.style.top = ((node.pos[1] - titleH + oy) * scale) + "px";
  el.style.width = (node.size[0] * scale) + "px";
  el.style.height = ((node.size[1] + titleH) * scale) + "px";
}

function repositionAllOverlays() {
  for (const id of overlays.keys()) {
    const node = app.graph?.getNodeById(id);
    if (node) repositionOverlay(node);
  }
}

/* ---- Group overlay management ---- */
const groupOverlays = new Map();

function createGroupOverlay(group) {
  removeGroupOverlay(group);
  const el = document.createElement("div");
  el.id = `ne-group-overlay-${group.id || group.title}`;
  el.style.cssText = `position:absolute;pointer-events:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#111122;border-radius:8px;border:3px solid #FFD700;color:white;font-family:Arial,sans-serif;overflow:hidden;cursor:default`;
  el.innerHTML = `<span style="font-size:32px;line-height:1">🔒</span><span style="font-size:15px;font-weight:bold;margin-top:6px">ENCRYPTED GROUP</span><span style="font-size:10px;margin-top:2px;opacity:0.6">right-click to decrypt</span>`;
  let menuVisible = false;
  el.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (menuVisible) return;
    menuVisible = true;
    const menu = document.createElement("div");
    menu.style.cssText = `position:fixed;z-index:9999;background:#2a2a2a;border:1px solid #555;border-radius:6px;padding:4px 0;font:13px Arial,sans-serif;color:white;box-shadow:0 4px 12px rgba(0,0,0,0.5)`;
    menu.style.left = e.clientX + "px";
    menu.style.top = e.clientY + "px";

    function item(text, fn) {
      const d = document.createElement("div");
      d.textContent = text;
      d.style.cssText = "padding:6px 20px;cursor:pointer";
      d.addEventListener("mouseenter", () => d.style.background = "#3a3a3a");
      d.addEventListener("mouseleave", () => d.style.background = "");
      d.addEventListener("click", () => { menu.remove(); menuVisible = false; fn(); });
      menu.appendChild(d);
    }

    item("🔓  Decrypt Group", () => promptDecryptGroup(group));

    document.body.appendChild(menu);
    const close = (ev) => { if (!menu.contains(ev.target) && ev.target !== el) { menu.remove(); menuVisible = false; document.removeEventListener("mousedown", close); } };
    setTimeout(() => document.addEventListener("mousedown", close), 0);
  });
  getOverlayParent().appendChild(el);
  groupOverlays.set(group, el);
  return el;
}

function removeGroupOverlay(group) {
  const old = groupOverlays.get(group);
  if (old) { old.remove(); groupOverlays.delete(group); }
}

function repositionGroupOverlay(group) {
  const el = groupOverlays.get(group);
  if (!el || !app.canvas?.canvas) return;
  const scale = app.canvas.ds.scale;
  const ox = app.canvas.ds.offset[0];
  const oy = app.canvas.ds.offset[1];
  const titleH = LiteGraph.NODE_TITLE_HEIGHT || 30;
  el.style.left = ((group.pos[0] + ox) * scale) + "px";
  el.style.top = ((group.pos[1] - titleH + oy) * scale) + "px";
  el.style.width = (group.size[0] * scale) + "px";
  el.style.height = ((group.size[1] + titleH) * scale) + "px";
}

function repositionAllGroupOverlays() {
  const active = new Set(app.graph?._groups || []);
  for (const group of groupOverlays.keys()) {
    if (active.has(group)) {
      repositionGroupOverlay(group);
    } else {
      const el = groupOverlays.get(group);
      if (el) el.remove();
      groupOverlays.delete(group);
    }
  }
}

/* ---- Node visual state ---- */
function applyEncryptedState(node) {
  node._origTitle = node.title;
  node.title = "🔒  Encrypted";
  node._origColor = node.color; node.color = "#2d2d2d";
  node._origBgColor = node.bgcolor; node.bgcolor = "#1a1a2e";
  node._origBoxColor = node.boxcolor; node.boxcolor = "#ffd700";
  createOverlay(node);
  repositionOverlay(node);
}

function removeEncryptedState(node) {
  node.title = node._origTitle || node.title;
  if (node._origColor !== undefined) node.color = node._origColor;
  if (node._origBgColor !== undefined) node.bgcolor = node._origBgColor;
  if (node._origBoxColor !== undefined) node.boxcolor = node._origBoxColor;
  delete node._origTitle; delete node._origColor; delete node._origBgColor; delete node._origBoxColor;
  removeOverlay(node);
}

/* ---- Node encrypt/decrypt ---- */
async function encryptNodeWithPassword(node, password) {
  if (node._encrypted) return;
  const values = getWidgetValues(node);
  const payload = { title: node.title, values };
  const encryptedData = await encryptData(password, payload);
  node._encrypted = true;
  node._encryptedData = encryptedData;
  node._decryptedValues = [...node.widgets_values];
  node.widgets_values = [];
  applyEncryptedState(node);
  node.setDirtyCanvas(true, true);
}

async function decryptNodeWithPassword(node, password) {
  if (!node._encrypted) return;
  const data = await decryptData(password, node._encryptedData);
  const values = Array.isArray(data) ? data : data.values;
  const origTitle = Array.isArray(data) ? null : data.title;
  node._encrypted = false;
  node._encryptedData = null;
  node._decryptedValues = null;
  node._origTitle = origTitle || node._origTitle;
  removeEncryptedState(node);
  setWidgetValues(node, values);
  node.setDirtyCanvas(true, true);
}

async function promptEncrypt(node) {
  const pw = prompt("Enter password to encrypt this node:");
  if (!pw) return;
  const pw2 = prompt("Confirm password:");
  if (pw !== pw2) { alert("Passwords do not match."); return; }
  await encryptNodeWithPassword(node, pw);
}

async function promptDecrypt(node) {
  const pw = prompt("Enter decryption password:");
  if (!pw) return;
  try {
    await decryptNodeWithPassword(node, pw);
  } catch { alert("Decryption failed – wrong password or corrupted data."); }
}

/* ---- Group encrypt/decrypt ---- */
function nodesInGroup(group) {
  if (typeof group.recomputeInsideNodes === "function") {
    group.recomputeInsideNodes();
    return group._nodes ? [...group._nodes] : [];
  }
  const EPS = 0.5;
  const [gx, gy] = group.pos;
  const [gw, gh] = group.size;
  return app.graph._nodes.filter(n =>
    n.pos[0] + EPS >= gx && n.pos[1] + EPS >= gy &&
    n.pos[0] + n.size[0] - EPS <= gx + gw &&
    n.pos[1] + n.size[1] - EPS <= gy + gh
  );
}

async function encryptGroupWithPassword(group, password) {
  if (group._encrypted) return;
  const nodes = nodesInGroup(group).filter(n => !n._encrypted);
  if (!nodes.length) { alert("No unencrypted nodes in this group."); return; }
  const payload = nodes.map(n => ({
    id: n.id,
    title: n.title,
    values: getWidgetValues(n),
  }));
  group._encryptedData = await encryptData(password, payload);
  group._encrypted = true;
  for (const node of nodes) {
    const nodePayload = { title: node.title, values: getWidgetValues(node) };
    node._encryptedData = await encryptData(password, nodePayload);
    node._encrypted = true;
    node._groupEncrypted = true;
    node._decryptedValues = [...node.widgets_values];
    node.widgets_values = [];
  }
  createGroupOverlay(group);
  repositionGroupOverlay(group);
  group.setDirtyCanvas(true, true);
}

async function decryptGroupWithPassword(group, password) {
  if (!group._encrypted) return;
  const payload = await decryptData(password, group._encryptedData);
  group._encrypted = false;
  group._encryptedData = null;
  removeGroupOverlay(group);
  for (const entry of payload) {
    const node = app.graph.getNodeById(entry.id);
    if (node) {
      node._encrypted = false;
      node._encryptedData = null;
      node._decryptedValues = null;
      node._groupEncrypted = false;
      setWidgetValues(node, entry.values);
    }
  }
  group.setDirtyCanvas(true, true);
}

async function promptEncryptGroup(group) {
  const pw = prompt("Enter password to encrypt this group:");
  if (!pw) return;
  const pw2 = prompt("Confirm password:");
  if (pw !== pw2) { alert("Passwords do not match."); return; }
  await encryptGroupWithPassword(group, pw);
}

async function promptDecryptGroup(group) {
  const pw = prompt("Enter decryption password:");
  if (!pw) return;
  try {
    await decryptGroupWithPassword(group, pw);
  } catch { alert("Decryption failed – wrong password or corrupted data."); }
}

/* ---- Extension ---- */
app.registerExtension({
  name: "Comfy.NodeEncrypt",
  async setup() {
    /* ---- Cleanup hooks ---- */
    const origClear = LGraph.prototype.clear;
    LGraph.prototype.clear = function () {
      for (const el of overlays.values()) el.remove();
      overlays.clear();
      for (const el of groupOverlays.values()) el.remove();
      groupOverlays.clear();
      return origClear.apply(this, arguments);
    };

    const origRemove = LGraph.prototype.remove;
    LGraph.prototype.remove = function (node) {
      removeOverlay(node);
      return origRemove.apply(this, arguments);
    };

    /* ---- Serialize: persist encrypted group data ---- */
    if (LGraphGroup?.prototype?.serialize) {
      const origGroupSerialize = LGraphGroup.prototype.serialize;
      LGraphGroup.prototype.serialize = function () {
        const data = origGroupSerialize.apply(this, arguments);
        if (this._encrypted && this._encryptedData) {
          data._encrypted = true;
          data._encryptedData = this._encryptedData;
        }
        return data;
      };
    }

    /* ---- Load: node & group encryption ---- */
    const origConfigure = LGraph.prototype.configure;
    LGraph.prototype.configure = function (data) {
      const result = origConfigure.apply(this, arguments);
      const encryptedGroups = new Set();
      if (data?.groups && this._groups) {
        for (let i = 0; i < data.groups.length && i < this._groups.length; i++) {
          if (data.groups[i]._encrypted) {
            const group = this._groups[i];
            group._encrypted = true;
            group._encryptedData = data.groups[i]._encryptedData;
            createGroupOverlay(group);
            repositionGroupOverlay(group);
            for (const node of nodesInGroup(group)) {
              encryptedGroups.add(node.id);
            }
          }
        }
      }
      for (const node of this._nodes) {
        let encryptedData = null;
        if (node.widgets_values?.[0]?.startsWith?.(ENCRYPTED_PREFIX)) {
          encryptedData = node.widgets_values[0].substring(ENCRYPTED_PREFIX.length);
        }
        if (encryptedData) {
          node._encrypted = true;
          node._encryptedData = encryptedData;
          node._decryptedValues = null;
          node._origTitle = node.properties?.__encryptedTitle || null;
          node.widgets_values = [];
          if (encryptedGroups.has(node.id)) {
            node._groupEncrypted = true;
          } else {
            applyEncryptedState(node);
          }
          node.setDirtyCanvas(true, true);
        }
      }
      return result;
    };

    /* ---- Save ---- */
    const origGraphToPrompt = app.graphToPrompt;
    app.graphToPrompt = async function () {
      const saved = [];
      for (const node of app.graph._nodes) {
        if (node._encrypted && node._decryptedValues) {
          saved.push({ node, old: [...node.widgets_values] });
          node.widgets_values = node._decryptedValues;
        }
      }
      const result = await origGraphToPrompt.apply(this, arguments);
      for (const { node, old } of saved) node.widgets_values = old;
      if (result?.workflow?.nodes) {
        for (const nd of result.workflow.nodes) {
          const node = app.graph.getNodeById(+nd.id);
          if (node?._encrypted) {
            nd.widgets_values = [ENCRYPTED_PREFIX + node._encryptedData];
            nd.title = "🔒  Encrypted";
            nd.color = "#2d2d2d";
            nd.bgcolor = "#1a1a2e";
            nd.boxcolor = "#ffd700";
            nd.properties = nd.properties || {};
            nd.properties.__encryptedTitle = node._origTitle || node.title;
          }
        }
      }
      return result;
    };

    /* ---- Reposition overlays on draw ---- */
    const origAfterDraw = app.canvas?.onDrawForeground;
    if (app.canvas) {
      app.canvas.onDrawForeground = function (ctx, canvas) {
        origAfterDraw?.call(this, ctx, canvas);
        repositionAllOverlays();
        repositionAllGroupOverlays();
      };
    }

    /* ---- Canvas menu (right-click near a group) ---- */
    function addGroupEncryptMenuOptions(options, group) {
      if (group._encrypted) {
        options.push(null, {
          content: "🔓  Decrypt Group",
          callback: () => promptDecryptGroup(group),
        });
      } else {
        const count = nodesInGroup(group).filter(n => !n._encrypted).length;
        if (count) {
          options.push(null, {
            content: "🔒  Encrypt Group (" + count + " nodes)",
            callback: () => promptEncryptGroup(group),
          });
        }
      }
    }

    const origCanvasMenu = LGraphCanvas.prototype.getCanvasMenuOptions;
    LGraphCanvas.prototype.getCanvasMenuOptions = function (...args) {
      const options = origCanvasMenu.apply(this, args);
      const pos = this.graph_mouse;
      const group = pos ? this.graph?.getGroupOnPos(pos[0], pos[1]) : null;
      if (group) addGroupEncryptMenuOptions(options, group);

      const selected = app.graph._nodes.filter(n => n.selected && !n._encrypted);
      if (selected.length > 1) {
        options.push(null, {
          content: "🔒  Encrypt Selected (" + selected.length + " nodes)",
          callback: async () => {
            const pw = prompt("Enter password to encrypt selected nodes:");
            if (!pw) return;
            const pw2 = prompt("Confirm password:");
            if (pw !== pw2) { alert("Passwords do not match."); return; }
            for (const n of selected) await encryptNodeWithPassword(n, pw);
            alert("Encrypted " + selected.length + " nodes");
          },
        });
      }
      return options;
    };

    /* ---- LGraphGroup.getMenuOptions (classic non-Vue mode) ---- */
    if (LGraphGroup?.prototype?.getMenuOptions) {
      const origGroupMenu = LGraphGroup.prototype.getMenuOptions;
      LGraphGroup.prototype.getMenuOptions = function () {
        const options = origGroupMenu.apply(this, arguments);
        addGroupEncryptMenuOptions(options, this);
        return options;
      };
    }

    /* ---- DOM contextmenu listener for groups (Vue mode) ---- */
    function showGroupMenu(group, clientX, clientY) {
      const menu = document.createElement("div");
      menu.style.cssText = `position:fixed;z-index:9999;background:#2a2a2a;border:1px solid #555;border-radius:6px;padding:4px 0;font:13px Arial,sans-serif;color:white;box-shadow:0 4px 12px rgba(0,0,0,0.5)`;
      menu.style.left = clientX + "px";
      menu.style.top = clientY + "px";

      function item(text, fn) {
        const d = document.createElement("div");
        d.textContent = text;
        d.style.cssText = "padding:6px 20px;cursor:pointer";
        d.addEventListener("mouseenter", () => d.style.background = "#3a3a3a");
        d.addEventListener("mouseleave", () => d.style.background = "");
        d.addEventListener("click", () => { menu.remove(); fn(); });
        menu.appendChild(d);
      }

      if (group._encrypted) {
        item("🔓  Decrypt Group", () => promptDecryptGroup(group));
      } else {
        const count = nodesInGroup(group).filter(n => !n._encrypted).length;
        if (count) {
          item("🔒  Encrypt Group (" + count + " nodes)", () => promptEncryptGroup(group));
        } else {
          item("(no unencrypted nodes in group)", () => {});
        }
      }

      document.body.appendChild(menu);
      const close = (ev) => { if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener("mousedown", close); } };
      setTimeout(() => document.addEventListener("mousedown", close), 0);
    }

    function onCanvasContextMenu(e) {
      const c = app.canvas;
      if (!c?.graph_mouse || !c.graph) return;
      if (c.graph.getNodeOnPos(c.graph_mouse[0], c.graph_mouse[1])) return;
      const group = c.graph.getGroupOnPos(c.graph_mouse[0], c.graph_mouse[1]);
      if (!group) return;
      e.preventDefault();
      e.stopPropagation();
      showGroupMenu(group, e.clientX, e.clientY);
    }

    if (app.canvas?.canvas) {
      app.canvas.canvas.addEventListener("contextmenu", onCanvasContextMenu, true);
    }
  },
  beforeRegisterNodeDef(nodeType) {
    const getOpts = nodeType.prototype.getExtraMenuOptions;
    nodeType.prototype.getExtraMenuOptions = function (canvas, options) {
      const r = getOpts?.apply(this, arguments);
      const node = this;
      if (node._encrypted) {
        if (node._groupEncrypted) {
          options.length = 0;
          options.push({
            content: "🔒  Part of Encrypted Group",
            callback: () => {},
          });
        } else {
          options.length = 0;
          options.push({
            content: "🔓  Decrypt Node",
            callback: () => promptDecrypt(node),
          });
        }
      } else {
        options.push({
          content: "🔒  Encrypt Node",
          callback: () => promptEncrypt(node),
        });
      }
      return r;
    };
  },
});
