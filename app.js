// Firebase v9 modular SDKs
import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.2/firebase-app.js";
import {
  getFirestore, collection, onSnapshot, query, orderBy,
  serverTimestamp, doc, setDoc, updateDoc, deleteDoc
} from "https://www.gstatic.com/firebasejs/9.22.2/firebase-firestore.js";

//  Firebase config
const firebaseConfig = {
  apiKey: "AIzaSyCWx4lACBywC9-HbWCbHA4VMn_QHhXVPnw",
  authDomain: "product-catalog-234a2.firebaseapp.com",
  projectId: "product-catalog-234a2",
  storageBucket: "product-catalog-234a2.firebasestorage.app",
  messagingSenderId: "280704771167",
  appId: "1:280704771167:web:06008cabc0a232141367ea",
  measurementId: "G-E7F91MSHXY"
};

// Init Firebase + Firestore
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// DOM refs
const form = document.getElementById("product-form");
const nameEl = document.getElementById("name");
const descEl = document.getElementById("desc");
const priceEl = document.getElementById("price");
const addStarsContainer = document.getElementById("add-stars");
const addRatingHidden = document.getElementById("add-rating");
const imageInput = document.getElementById("image");
const addThumb = document.getElementById("add-thumb");
const addFileText = document.getElementById("add-file-text");

const listEl = document.getElementById("product-list");
const emptyEl = document.getElementById("empty");

let currentProducts = [];
let addPreviewURL = null;

// Local image storage helpers
const IMG_PREFIX = "productImage:";

function loadImageForProduct(id) {
  try { return localStorage.getItem(IMG_PREFIX + id); } catch { return null; }
}
function saveImageForProduct(id, dataURL) {
  try {
    localStorage.setItem(IMG_PREFIX + id, dataURL);
    return true;
  } catch (e) {
    console.error("LocalStorage save failed:", e);
    alert("Not enough local storage space. Try a smaller image.");
    return false;
  }
}
function removeImageForProduct(id) {
  try { localStorage.removeItem(IMG_PREFIX + id); } catch {}
}

// Star input (accessible)
function initStarInput(container, hiddenInput, initial = 0) {
  container.innerHTML = "";
  container.setAttribute("tabindex", "0");
  const updateUI = (val) => {
    hiddenInput.value = String(val);
    const stars = container.querySelectorAll(".star-btn");
    stars.forEach((btn, i) => {
      const v = i + 1;
      btn.classList.toggle("active", v <= val);
      btn.setAttribute("aria-checked", v === val ? "true" : "false");
    });
  };
  for (let i = 1; i <= 5; i++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "star-btn";
    btn.textContent = "★";
    btn.dataset.value = String(i);
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-label", `${i} star${i > 1 ? "s" : ""}`);
    btn.addEventListener("click", () => updateUI(i));
    container.appendChild(btn);
  }
  container.addEventListener("keydown", (e) => {
    const allowed = ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End","0","1","2","3","4","5"];
    if (!allowed.includes(e.key)) return;
    e.preventDefault();
    let v = parseInt(hiddenInput.value || "0", 10);
    if (e.key === "ArrowRight" || e.key === "ArrowUp") v = Math.min(5, v + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") v = Math.max(0, v - 1);
    else if (e.key === "Home") v = 0;
    else if (e.key === "End") v = 5;
    else if (/^[0-5]$/.test(e.key)) v = parseInt(e.key, 10);
    updateUI(v);
  });
  updateUI(initial);
}
initStarInput(addStarsContainer, addRatingHidden, 0);

// Add-form image preview
imageInput.addEventListener("change", () => {
  if (addPreviewURL) URL.revokeObjectURL(addPreviewURL);
  const file = imageInput.files?.[0];
  if (!file) {
    addThumb.style.backgroundImage = "";
    addFileText.textContent = "Click to upload or drop an image (compressed to fit local storage)";
    return;
  }
  addPreviewURL = URL.createObjectURL(file);
  addThumb.style.backgroundImage = `url(${addPreviewURL})`;
  addFileText.textContent = `${file.name} (${Math.round(file.size/1024)} KB)`;
});

// Add product (image -> localStorage, data -> Firestore)
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = nameEl.value.trim();
  const description = descEl.value.trim();
  const rating = clamp(parseInt(addRatingHidden.value || "0", 10), 0, 5);
  const price = parseFloat((priceEl?.value || "").trim());
  const file = imageInput.files?.[0] || null;

  if (!name || !description) {
    alert("Please fill in name and description.");
    return;
  }

  const refDoc = doc(collection(db, "products"));
  try {
    // Save image first (so render finds it immediately)
    if (file) {
      const dataURL = await readAndCompressImage(file, { maxSide: 1024, quality: 0.82 });
      if (!saveImageForProduct(refDoc.id, dataURL)) {
        // If saving fails, continue without image
      }
    }

    await setDoc(refDoc, {
      name,
      description,
      rating,
      price: isFinite(price) ? price : null,
      createdAt: serverTimestamp()
    });

    // Reset form + preview
    form.reset();
    initStarInput(addStarsContainer, addRatingHidden, 0);
    if (addPreviewURL) URL.revokeObjectURL(addPreviewURL);
    addPreviewURL = null;
    addThumb.style.backgroundImage = "";
    addFileText.textContent = "Click to upload or drop an image (compressed to fit local storage)";
    nameEl.focus();
  } catch (err) {
    console.error(err);
    alert("Failed to add product: " + err.message);
  }
});

// Live query + render
const q = query(collection(db, "products"), orderBy("createdAt", "desc"));
onSnapshot(q, (snap) => {
  const items = [];
  snap.forEach((d) => items.push({ id: d.id, ...d.data() }));
  currentProducts = items;
  renderList(items);
});

function renderList(items) {
  emptyEl.style.display = items.length ? "none" : "block";
  listEl.innerHTML = items.map(productCardHTML).join("");
}

function productCardHTML(p) {
  const rating = clamp(Number(p.rating) || 0, 0, 5);
  const localURL = loadImageForProduct(p.id);
  const hasImg = !!localURL;
  const alt = (p.name || "Product") + " image";
  const priceText = typeof p.price === "number" && isFinite(p.price) ? formatLKR(p.price) : "";
  return `
    <li class="product" data-id="${escapeAttr(p.id)}" data-has-img="${hasImg}">
      <div class="media">
        ${hasImg ? `<img src="${escapeAttr(localURL)}" alt="${escapeAttr(alt)}" loading="lazy" />` : `<div class="noimg">${initial(p.name)}</div>`}
      </div>
      <div class="overlay">
        <div class="row">
          <h3 class="name">${escapeHTML(p.name || "")}</h3>
          <div class="stars" title="${rating}/5">${renderStars(rating)}</div>
        </div>
        ${priceText ? `<div class="price">${priceText}</div>` : ""}
        <p class="desc">${escapeHTML(p.description || "")}</p>
        <div class="actions">
          <button class="btn ghost edit-btn">Edit</button>
          <button class="btn danger delete-btn">Delete</button>
        </div>
      </div>
    </li>
  `;
}

function renderStars(n) {
  let out = "";
  for (let i = 1; i <= 5; i++) out += `<span class="star ${i <= n ? "filled" : ""}">★</span>`;
  return out;
}

// Delegated actions: delete / edit / save / cancel
listEl.addEventListener("click", async (e) => {
  const li = e.target.closest(".product");
  if (!li) return;
  const id = li.dataset.id;

  if (e.target.matches(".delete-btn")) {
    const ok = confirm("Delete this product?");
    if (!ok) return;
    try {
      removeImageForProduct(id);
      await deleteDoc(doc(db, "products", id));
    } catch (err) {
      console.error(err);
      alert("Failed to delete: " + err.message);
    }
  }

  if (e.target.matches(".edit-btn")) {
    openEditMode(id);
  }

  if (e.target.matches(".cancel-edit")) {
    renderList(currentProducts);
  }
});

listEl.addEventListener("submit", async (e) => {
  if (!e.target.matches(".edit-form")) return;
  e.preventDefault();

  const form = e.target;
  const li = form.closest(".product");
  const id = li.dataset.id;

  const name = form.elements["name"].value.trim();
  const description = form.elements["description"].value.trim();
  const rating = clamp(parseInt(form.elements["rating"].value || "0", 10), 0, 5);
  const priceVal = parseFloat((form.elements["price"]?.value || "").trim());
  const file = form.elements["image"].files?.[0] || null;

  if (!name || !description) {
    alert("Please fill in name and description.");
    return;
  }

  try {
    if (file) {
      const dataURL = await readAndCompressImage(file, { maxSide: 1024, quality: 0.82 });
      saveImageForProduct(id, dataURL);
    }
    await updateDoc(doc(db, "products", id), {
      name,
      description,
      rating,
      price: isFinite(priceVal) ? priceVal : null,
      updatedAt: serverTimestamp()
    });
    // Snapshot will re-render
  } catch (err) {
    console.error(err);
    alert("Failed to update: " + err.message);
  }
});

// Edit mode UI
function openEditMode(id) {
  const p = currentProducts.find(x => x.id === id);
  if (!p) return;
  const li = listEl.querySelector(`.product[data-id="${cssEscape(id)}"]`);
  if (!li) return;

  const rating = clamp(Number(p.rating) || 0, 0, 5);
  const localURL = loadImageForProduct(id);
  const bg = localURL ? `url('${escapeAttr(localURL)}')` : "none";
  const price = typeof p.price === "number" && isFinite(p.price) ? p.price : "";

  li.innerHTML = `
    <form class="edit-form">
      <div class="field">
        <label>Name</label>
        <input name="name" type="text" required maxlength="80" value="${escapeAttr(p.name || "")}" />
      </div>
      <div class="field">
        <label>Description</label>
        <textarea name="description" rows="3" required maxlength="500">${escapeHTML(p.description || "")}</textarea>
      </div>
      <div class="field">
        <label>Rating</label>
        <div class="star-input" role="radiogroup" aria-label="Edit rating"></div>
        <input type="hidden" name="rating" value="${rating}" />
      </div>
      <div class="field">
        <label>Price</label>
        <input name="price" type="number" min="0" step="0.01" value="${escapeAttr(price)}" />
      </div>
      <div class="field">
        <label>Image (local)</label>
        <label class="file-drop">
          <input type="file" accept="image/*" name="image" hidden />
          <div class="file-drop-inner">
            <div class="thumb" style="background-image: ${bg}"></div>
            <div class="file-text">${localURL ? "Click to replace image" : "Click to add image"}</div>
          </div>
        </label>
      </div>
      <div class="actions">
        <button type="button" class="btn ghost cancel-edit">Cancel</button>
        <button type="submit" class="btn primary">Save</button>
      </div>
    </form>
  `;

  const starWrap = li.querySelector(".star-input");
  const hidden = li.querySelector('input[name="rating"]');
  initStarInput(starWrap, hidden, rating);

  // Local preview for edit image
  const fileInput = li.querySelector('input[name="image"]');
  const thumb = li.querySelector(".thumb");
  let editPreviewURL = null;
  fileInput.addEventListener("change", () => {
    if (editPreviewURL) URL.revokeObjectURL(editPreviewURL);
    const file = fileInput.files?.[0];
    if (!file) {
      thumb.style.backgroundImage = bg;
      return;
    }
    editPreviewURL = URL.createObjectURL(file);
    thumb.style.backgroundImage = `url(${editPreviewURL})`;
  });
}

// Image compression (fit maxSide, then toDataURL)
async function readAndCompressImage(file, opts = {}) {
  const maxSide = opts.maxSide ?? 1024;
  const quality = opts.quality ?? 0.85;
  const mime = "image/webp"; // small and widely supported

  const dataURL = await fileToDataURL(file);
  try {
    const img = await loadImage(dataURL);
    const { w, h } = fitWithin(img.width, img.height, maxSide);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL(mime, quality);
  } catch {
    // Fallback: original data URL (may be big)
    return dataURL;
  }
}

function fileToDataURL(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result);
    fr.onerror = rej;
    fr.readAsDataURL(file);
  });
}
function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = rej;
    img.src = src;
  });
}
function fitWithin(w, h, maxSide) {
  if (Math.max(w, h) <= maxSide) return { w, h };
  const scale = maxSide / Math.max(w, h);
  return { w: Math.round(w * scale), h: Math.round(h * scale) };
}

// Utilities
function escapeHTML(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}
function escapeAttr(str) { return escapeHTML(str).replace(/\n/g, " "); }
function cssEscape(str) { return String(str).replace(/(["\\.#\[\]\(\):])/g, "\\$1"); }
function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
function initial(name) {
  const c = (name || "").trim().charAt(0).toUpperCase();
  return c || "★";
}

// Currency formatting (LKR)
function formatLKR(n) {
  const v = Number(n);
  if (!isFinite(v)) return "";
  // Use ISO code explicitly per request
  return 'LKR ' + v.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}