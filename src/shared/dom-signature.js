(function domSignatureModule(App) {
  function normalize(value = "") {
    return String(value)
      .toLowerCase()
      .replace(/[_\-./()[\]{}:;,*?'"`~!@#$%^&+=|\\]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function compact(value = "") {
    return normalize(value).replace(/\s+/g, "");
  }

  function hashText(value = "") {
    let hash = 2166136261;
    const text = String(value);
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function textFrom(selector, root = document) {
    return [...root.querySelectorAll(selector)]
      .map((node) => node.innerText || node.textContent || "")
      .join(" ");
  }

  function isVisibleElement(element) {
    if (!element || !(element instanceof Element)) return false;
    if (element.disabled || element.readOnly) return false;
    return element.getClientRects().length > 0 || element.offsetParent !== null;
  }

  function labelFor(element) {
    if (!element.id) return "";
    const label = [...document.querySelectorAll("label")].find(
      (candidate) => candidate.htmlFor === element.id
    );
    return label?.innerText || label?.textContent || "";
  }

  function ariaLabelledBy(element) {
    const ids = (element.getAttribute("aria-labelledby") || "").split(/\s+/).filter(Boolean);
    return ids.map((id) => document.getElementById(id)?.innerText || "").join(" ");
  }

  function closestLabel(element) {
    const label = element.closest("label");
    return label?.innerText || label?.textContent || "";
  }

  function legendText(element) {
    const fieldset = element.closest("fieldset");
    const legend = fieldset?.querySelector("legend");
    return legend?.innerText || legend?.textContent || "";
  }

  function shortParentText(element) {
    const parent = element.closest("div, li, section, p, td, th");
    if (!parent || parent === document.body) return "";
    const clone = parent.cloneNode(true);
    clone.querySelectorAll("input, textarea, select, button, option, script, style").forEach((node) => {
      node.remove();
    });
    return (clone.innerText || clone.textContent || "").slice(0, 240);
  }

  function accessibleName(element) {
    return normalize(
      [
        labelFor(element),
        closestLabel(element),
        ariaLabelledBy(element),
        element.getAttribute("aria-label"),
        element.getAttribute("placeholder"),
        legendText(element),
        shortParentText(element)
      ]
        .filter(Boolean)
        .join(" ")
    );
  }

  function fieldKey(element) {
    return normalize(
      [
        element.getAttribute("autocomplete"),
        element.getAttribute("name"),
        element.getAttribute("id"),
        element.getAttribute("data-testid"),
        element.getAttribute("data-automation-id")
      ]
        .filter(Boolean)
        .join(" ")
    );
  }

  function inputKind(element) {
    const tagName = element.tagName.toLowerCase();
    if (element.isContentEditable) return "contenteditable";
    if (tagName === "input") return normalize(element.type || "text") || "text";
    return tagName;
  }

  function optionTexts(element) {
    const kind = inputKind(element);
    if (kind === "select") {
      return [...element.options].map((option) =>
        normalize([option.textContent, option.value].filter(Boolean).join(" "))
      );
    }
    if (kind === "radio" && element.name) {
      return [...document.querySelectorAll(`input[type="radio"][name="${CSS.escape(element.name)}"]`)]
        .map((radio) => normalize([accessibleName(radio), radio.value].join(" ")));
    }
    return [];
  }

  function domAnchorPath(element) {
    const parts = [];
    let current = element;
    while (current && current.nodeType === Node.ELEMENT_NODE && current !== document.body) {
      const tag = current.tagName.toLowerCase();
      const stableId = current.id ? `#${current.id}` : "";
      const testId = current.getAttribute("data-testid");
      const automationId = current.getAttribute("data-automation-id");
      let part = tag;
      if (stableId) {
        part += stableId;
      } else if (testId || automationId) {
        part += `[data=${testId || automationId}]`;
      } else {
        const siblings = [...current.parentElement?.children || []].filter(
          (node) => node.tagName === current.tagName
        );
        const index = siblings.indexOf(current) + 1;
        part += `:nth(${index})`;
      }
      parts.unshift(part);
      current = current.parentElement;
      if (parts.length >= 7) break;
    }
    return parts.join(">");
  }

  function formSignature(element) {
    const form = element.closest("form");
    const root = form || element.closest("main, section, article, div") || document.body;
    const descriptor = [
      form?.getAttribute("name") || "",
      form?.getAttribute("id") || "",
      form?.getAttribute("action") || "",
      textFrom("legend,label,h1,h2,h3", root).slice(0, 1000)
    ].join("|");
    return hashText(normalize(descriptor));
  }

  function nearbyTextHash(element) {
    return hashText(normalize(shortParentText(element)));
  }

  function fingerprint(element) {
    return {
      host: location.host,
      path: location.pathname,
      pathPattern: location.pathname.replace(/\/\d+|\/[a-f0-9]{8,}/gi, "/*"),
      formSignature: formSignature(element),
      accessibleName: accessibleName(element),
      fieldKey: fieldKey(element),
      placeholder: normalize(element.getAttribute("placeholder") || ""),
      inputKind: inputKind(element),
      optionTexts: optionTexts(element),
      domAnchorPath: domAnchorPath(element),
      nearbyTextHash: nearbyTextHash(element)
    };
  }

  function usableFields(root = document) {
    const textTypes = new Set([
      "",
      "text",
      "email",
      "tel",
      "url",
      "search",
      "number",
      "date",
      "month",
      "time"
    ]);
    const seenRadios = new Set();
    return [...root.querySelectorAll("input, textarea, select, [contenteditable='true']")]
      .filter((element) => {
        if (!isVisibleElement(element)) return false;
        const kind = inputKind(element);
        if (kind === "radio") {
          const key = element.name || accessibleName(element) || element.value;
          if (seenRadios.has(key)) return false;
          seenRadios.add(key);
        }
        return (
          textTypes.has(kind) ||
          kind === "textarea" ||
          kind === "select" ||
          kind === "radio" ||
          kind === "checkbox" ||
          kind === "contenteditable"
        );
      });
  }

  App.dom = {
    normalize,
    compact,
    hashText,
    accessibleName,
    fieldKey,
    inputKind,
    fingerprint,
    usableFields
  };
})(globalThis.ApplyPilot);
