(() => {
  "use strict";

  const config = window.CARDIGEN_CONFIG;
  if (!config || !Array.isArray(config.sideDefaults) || config.sideDefaults.length !== 2) {
    throw new Error("Cardigen requires two configured card sides.");
  }

  const editors = [
    document.getElementById("side-1"),
    document.getElementById("side-2"),
  ];
  const warnings = [
    document.getElementById("side-1-warning"),
    document.getElementById("side-2-warning"),
  ];
  const secondColumn = document.getElementById("side-2-column");
  const doubleSided = document.getElementById("double-sided");
  const printButton = document.getElementById("print-button");
  const shareButton = document.getElementById("share-button");
  const downloadButton = document.getElementById("download-button");
  const printRoot = document.getElementById("print-root");
  const toolbarButtons = [...document.querySelectorAll(".format-button")];
  const restoreButtons = [...document.querySelectorAll(".restore-button")];

  const MIN_FONT_SIZE = 0.8;
  const MAX_FONT_SIZE = 1.8;
  const TYPEFACES = [
    ["Helvetica", "Helvetica, Arial, sans-serif"],
    ["Georgia", "Georgia, serif"],
    ["Times New Roman", '"Times New Roman", Times, serif'],
    ["Verdana", "Verdana, sans-serif"],
    ["Courier New", '"Courier New", Courier, monospace'],
    ["Andale Mono", '"Andale Mono", "Courier New", monospace'],
  ];

  let activeEditor = editors[0];
  let savedRange = null;
  let overflowFrame = null;
  let typefaceIndex = 0;
  const fontButton = document.getElementById("font-button");

  const textColor = cssColor(config.textColor, "#000000");
  const backgroundColor = cssColor(config.backgroundColor, "#ffffff");
  document.documentElement.style.setProperty("--card-text", textColor);
  document.documentElement.style.setProperty("--card-background", backgroundColor);

  document.title =
    config.documentTitle || `${config.pageTitle || "Cardigen"} — Cardigen`;
  document.getElementById("page-title").textContent =
    config.pageTitle || "Cardigen";

  editors.forEach((editor, index) => {
    editor.innerHTML = config.sideDefaults[index].trim();
    editor.addEventListener("focus", () => {
      activeEditor = editor;
      rememberSelection();
      updateToolbarState();
    });
    editor.addEventListener("input", scheduleOverflowCheck);
    editor.addEventListener("keyup", () => {
      rememberSelection();
      updateToolbarState();
    });
    editor.addEventListener("mouseup", () => {
      rememberSelection();
      updateToolbarState();
    });
    editor.addEventListener("paste", pastePlainText);
    editor.addEventListener("drop", preventFormattedDrop);
  });

  document.addEventListener("selectionchange", () => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const candidate = editors.find((editor) =>
      editor.contains(selection.anchorNode),
    );
    if (!candidate || candidate.contentEditable !== "true") return;

    activeEditor = candidate;
    savedRange = selection.getRangeAt(0).cloneRange();
    updateToolbarState();
  });

  toolbarButtons.forEach((button) => {
    if (!button.dataset.size) button.setAttribute("aria-pressed", "false");
    button.addEventListener("pointerdown", (event) => {
      captureCurrentSelection();
      event.preventDefault();
    });
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => {
      if (button.dataset.size) {
        changeFontSize(Number(button.dataset.size));
        return;
      }
      applyCommand(button.dataset.command);
    });
  });

  fontButton.addEventListener("click", () => {
    typefaceIndex = (typefaceIndex + 1) % TYPEFACES.length;
    applyTypeface(typefaceIndex);
    scheduleOverflowCheck();
  });

  restoreButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const sideIndex = Number(button.dataset.side) - 1;
      const confirmed = window.confirm(
        "Restore this card’s default text? Your changes to this card will be lost.",
      );
      if (!confirmed) return;

      editors[sideIndex].innerHTML = config.sideDefaults[sideIndex].trim();
      activeEditor = editors[sideIndex];
      savedRange = null;
      scheduleOverflowCheck();
      editors[sideIndex].focus();
    });
  });

  doubleSided.addEventListener("click", () => {
    const enabled = !isDoubleSided();
    doubleSided.setAttribute("aria-pressed", String(enabled));
    doubleSided.textContent = enabled ? "Double sided" : "Single sided";
    updateSecondSideState();
  });
  printButton.addEventListener("click", requestPrint);
  shareButton.hidden = !canShareImageFile();
  shareButton.addEventListener("click", shareCardImage);
  downloadButton.addEventListener("click", downloadCardImage);
  window.addEventListener("beforeprint", buildPrintPages);
  window.addEventListener("resize", scheduleOverflowCheck);

  updateSecondSideState();
  scheduleOverflowCheck();
  updateFontSizeButtons();
  applyTypeface(0);

  function cssColor(value, fallback) {
    if (typeof value !== "string") return fallback;
    const candidate = value.trim();
    if (!candidate) return fallback;
    const probe = document.createElement("span");
    probe.style.color = candidate;
    return probe.style.color ? candidate : fallback;
  }

  function applyTypeface(index) {
    const [name, family] = TYPEFACES[index];
    fontButton.textContent = name;
    fontButton.style.fontFamily = family;
    fontButton.setAttribute("aria-label", `Font: ${name}`);
    editors.forEach((editor) => editor.style.setProperty("--font", family));
  }

  function rememberSelection() {
    const selection = window.getSelection();
    if (
      !selection ||
      selection.rangeCount === 0 ||
      !activeEditor.contains(selection.anchorNode)
    ) {
      return;
    }
    savedRange = selection.getRangeAt(0).cloneRange();
  }

  function captureCurrentSelection() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const candidate = editors.find((editor) =>
      editor.contains(selection.anchorNode),
    );
    if (!candidate || candidate.contentEditable !== "true") return;

    activeEditor = candidate;
    savedRange = selection.getRangeAt(0).cloneRange();
  }

  function restoreSelection() {
    activeEditor.focus();
    if (!savedRange || !activeEditor.contains(savedRange.commonAncestorContainer)) {
      return;
    }

    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(savedRange);
  }

  function applyCommand(command) {
    if (!command) return;

    captureCurrentSelection();
    if (activeEditor.contentEditable !== "true") return;
    restoreSelection();
    document.execCommand(command, false);
    rememberSelection();
    updateToolbarState();
    scheduleOverflowCheck();
  }

  function updateToolbarState() {
    toolbarButtons.forEach((button) => {
      if (button.dataset.size) return;
      const command = button.dataset.command;
      let isActive = false;
      try {
        isActive = document.queryCommandState(command);
      } catch {
        isActive = false;
      }
      button.setAttribute("aria-pressed", String(isActive));
    });
    updateFontSizeButtons();
  }

  function elementFontSize(element) {
    let current = element;
    while (current && !editors.includes(current)) {
      const raw = current.style && current.style.getPropertyValue("--size");
      if (raw) return Math.round(parseFloat(raw) * 10) / 10;
      current = current.parentElement;
    }
    return 1;
  }

  function selectionFontSizes() {
    if (
      !savedRange ||
      !activeEditor.contains(savedRange.commonAncestorContainer)
    ) {
      return [1];
    }

    if (savedRange.collapsed) {
      const container = savedRange.startContainer;
      const element =
        container.nodeType === Node.ELEMENT_NODE
          ? container
          : container.parentElement;
      return [elementFontSize(element)];
    }

    const root =
      savedRange.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? savedRange.commonAncestorContainer
        : savedRange.commonAncestorContainer.parentElement;
    const sizes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent.replace(/\u200B/g, "");
      if (!text || !savedRange.intersectsNode(walker.currentNode)) continue;
      sizes.push(elementFontSize(walker.currentNode.parentElement));
    }
    return sizes.length ? sizes : [1];
  }

  function updateFontSizeButtons() {
    const sizes = selectionFontSizes();
    toolbarButtons.forEach((button) => {
      if (!button.dataset.size) return;
      const delta = Number(button.dataset.size);
      const blocked = sizes.every((size) => {
        const next = Math.round((size + delta) * 10) / 10;
        return next < MIN_FONT_SIZE || next > MAX_FONT_SIZE;
      });
      button.disabled = blocked;
    });
  }

  function changeFontSize(delta) {
    captureCurrentSelection();
    if (activeEditor.contentEditable !== "true") return;
    restoreSelection();
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);

    if (range.collapsed) {
      const container = range.startContainer;
      const element =
        container.nodeType === Node.ELEMENT_NODE
          ? container
          : container.parentElement;
      const current = elementFontSize(element);
      const next = clampedFontSize(current + delta);
      if (next === current) return;
      const span = document.createElement("span");
      span.style.setProperty("--size", next.toFixed(1));
      const marker = document.createTextNode("\u200B");
      span.appendChild(marker);
      range.insertNode(span);
      const caret = document.createRange();
      caret.setStart(marker, marker.length);
      caret.collapse(true);
      selection.removeAllRanges();
      selection.addRange(caret);
      savedRange = caret.cloneRange();
    } else {
      const root =
        range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement;
      const nodes = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        if (range.intersectsNode(walker.currentNode)) nodes.push(walker.currentNode);
      }
      nodes.forEach((node) => {
        if (!node.textContent.replace(/\u200B/g, "")) return;
        let target = node;
        if (range.startContainer === target && range.startOffset > 0) {
          target = target.splitText(range.startOffset);
        }
        if (range.endContainer === target && range.endOffset < target.length) {
          target.splitText(range.endOffset);
        }
        const current = elementFontSize(target.parentElement);
        const next = clampedFontSize(current + delta);
        if (next !== current) setTextFontSize(target, next);
      });
      rememberSelection();
    }

    updateToolbarState();
    scheduleOverflowCheck();
  }

  function clampedFontSize(value) {
    const rounded = Math.round(value * 10) / 10;
    return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, rounded));
  }

  function setTextFontSize(textNode, size) {
    const parent = textNode.parentElement;
    if (
      parent &&
      !editors.includes(parent) &&
      parent.style.getPropertyValue("--size") &&
      parent.childNodes.length === 1
    ) {
      parent.style.setProperty("--size", size.toFixed(1));
      return;
    }

    const span = document.createElement("span");
    span.style.setProperty("--size", size.toFixed(1));
    textNode.replaceWith(span);
    span.appendChild(textNode);
  }

  function pastePlainText(event) {
    event.preventDefault();
    const text = event.clipboardData
      .getData("text/plain")
      .replace(/\r\n?/g, "\n");
    document.execCommand("insertText", false, text);
  }

  function preventFormattedDrop(event) {
    event.preventDefault();
  }

  function isDoubleSided() {
    return doubleSided.getAttribute("aria-pressed") === "true";
  }

  function updateSecondSideState() {
    const enabled = isDoubleSided();
    secondColumn.classList.toggle("is-disabled", !enabled);
    editors[1].contentEditable = String(enabled);
    editors[1].setAttribute("aria-disabled", String(!enabled));
    restoreButtons[1].disabled = !enabled;

    if (!enabled && activeEditor === editors[1]) {
      activeEditor = editors[0];
      savedRange = null;
      editors[0].focus();
    }

    scheduleOverflowCheck();
  }

  function hasOverflow(editor) {
    return (
      editor.scrollHeight > editor.clientHeight + 1 ||
      editor.scrollWidth > editor.clientWidth + 1
    );
  }

  function scheduleOverflowCheck() {
    if (overflowFrame) cancelAnimationFrame(overflowFrame);
    overflowFrame = requestAnimationFrame(() => {
      overflowFrame = null;
      editors.forEach((editor, index) => {
        const relevant = index === 0 || isDoubleSided();
        warnings[index].hidden = !(relevant && hasOverflow(editor));
      });
    });
  }

  function sidesForOutput() {
    return isDoubleSided() ? editors : [editors[0]];
  }

  function outputWouldClip() {
    return sidesForOutput().some((editor) => hasOverflow(editor));
  }

  function confirmClipping(action) {
    if (!outputWouldClip()) return true;
    return window.confirm(
      `At least one card has too much text. Extra text will be clipped when ${action}. Continue anyway?`,
    );
  }

  function requestPrint() {
    if (!confirmClipping("printed")) return;
    buildPrintPages();
    window.print();
  }

  function canShareImageFile() {
    if (!navigator.share || !navigator.canShare) return false;
    const png = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      ),
      (char) => char.charCodeAt(0),
    );
    try {
      return navigator.canShare({
        files: [new File([png], "card.png", { type: "image/png" })],
      });
    } catch {
      return false;
    }
  }

  function cardFileName() {
    const title = cardTitle()
      .replace(/[\\/:*?"<>|]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    const today = new Date();
    const months = [
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ];
    const day = String(today.getDate()).padStart(2, "0");
    const date = `${day}-${months[today.getMonth()]}-${today.getFullYear()}`;
    return `${title || "Card"} ${date}.png`;
  }

  function cardTitle() {
    const text = editors[0].innerText.replace(/\u200B/g, "");
    const line = text
      .split(/\n+/)
      .map((part) => part.trim())
      .find(Boolean);
    return line || config.pageTitle || "Card";
  }

  async function shareCardImage() {
    if (!confirmClipping("shared")) return;
    const blob = await renderCardPng(sidesForOutput());
    const file = new File([blob], cardFileName(), { type: "image/png" });
    try {
      await navigator.share({ files: [file], title: cardTitle() });
    } catch (error) {
      if (error && error.name === "AbortError") return;
    }
  }

  async function downloadCardImage() {
    if (!confirmClipping("saved")) return;
    const blob = await renderCardPng(sidesForOutput());
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = cardFileName();
    link.click();
    URL.revokeObjectURL(url);
  }

  async function renderCardPng(sides) {
    const scale = 3;
    const stage = document.createElement("div");
    stage.className = "card-export-stage";
    stage.style.setProperty("--preview-scale", String(scale));
    sides.forEach((editor) => {
      const card = document.createElement("div");
      card.className = "card-editor";
      card.style.setProperty("--font", TYPEFACES[typefaceIndex][1]);
      card.style.borderWidth = `${scale}pt`;
      card.innerHTML = editor.innerHTML.replace(/\u200B/g, "");
      stage.append(card);
    });

    document.body.append(stage);
    try {
      await document.fonts.ready;
      const canvas = paintCards(stage);
      return await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Could not create the card image."));
        }, "image/png");
      });
    } finally {
      stage.remove();
    }
  }

  function paintCards(stage) {
    const stageRect = stage.getBoundingClientRect();
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(stageRect.width);
    canvas.height = Math.ceil(stageRect.height);
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);

    stage.querySelectorAll(".card-editor").forEach((card) => {
      const rect = card.getBoundingClientRect();
      const x = rect.left - stageRect.left;
      const y = rect.top - stageRect.top;
      const style = getComputedStyle(card);
      context.fillStyle = style.backgroundColor;
      context.fillRect(x, y, rect.width, rect.height);
      context.save();
      context.beginPath();
      context.rect(x, y, rect.width, rect.height);
      context.clip();
      paintCardText(context, card, stageRect);
      context.restore();
      const lineWidth = parseFloat(style.borderTopWidth) || 1;
      context.strokeStyle = style.borderTopColor;
      context.lineWidth = lineWidth;
      context.strokeRect(
        x + lineWidth / 2,
        y + lineWidth / 2,
        rect.width - lineWidth,
        rect.height - lineWidth,
      );
    });

    return canvas;
  }

  function paintCardText(context, card, origin) {
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((node) => {
      if (!node.textContent.replace(/\u200B/g, "")) return;
      const style = getComputedStyle(node.parentElement);
      context.font = style.font;
      context.fillStyle = style.color;
      context.textAlign = "left";
      context.textBaseline = "alphabetic";
      textLines(node).forEach((line) => {
        const drawn = line.text.replace(/\u200B/g, "");
        if (!drawn) return;
        const x = line.rect.left - origin.left;
        const y = line.rect.top - origin.top;
        const measured = context.measureText(drawn);
        const ascent =
          measured.actualBoundingBoxAscent || parseFloat(style.fontSize) * 0.8;
        context.fillText(drawn, x, y + ascent);
        const decoration = `${style.textDecorationLine || ""} ${style.textDecoration || ""}`;
        if (decoration.includes("underline")) {
          const thickness = Math.max(1, parseFloat(style.fontSize) / 12);
          context.fillRect(x, y + ascent + thickness, line.rect.width, thickness);
        }
      });
    });
  }

  function textLines(node) {
    const text = node.textContent;
    const lines = [];
    let start = 0;
    while (start < text.length) {
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, Math.min(text.length, start + 1));
      const first = range.getClientRects()[0];
      if (!first) {
        start += 1;
        continue;
      }
      let low = start + 1;
      let high = text.length;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        range.setEnd(node, mid);
        const rects = [...range.getClientRects()];
        const sameLine =
          rects.length > 0 && rects.every((rect) => Math.abs(rect.top - first.top) < 0.5);
        if (sameLine) low = mid;
        else high = mid - 1;
      }
      range.setStart(node, start);
      range.setEnd(node, low);
      lines.push({ text: text.slice(start, low), rect: range.getBoundingClientRect() });
      start = low;
    }
    return lines;
  }

  function buildPrintPages() {
    printRoot.replaceChildren();
    const sidesToPrint = isDoubleSided() ? editors : [editors[0]];

    sidesToPrint.forEach((editor) => {
      const page = document.createElement("section");
      page.className = "print-page";

      for (let index = 0; index < 8; index += 1) {
        const card = document.createElement("div");
        card.className = "print-card";
        card.style.setProperty("--font", TYPEFACES[typefaceIndex][1]);

        const content = document.createElement("div");
        content.className = "print-content";
        content.innerHTML = editor.innerHTML.replace(/\u200B/g, "");

        card.append(content);
        page.append(card);
      }

      printRoot.append(page);
    });
  }
})();
