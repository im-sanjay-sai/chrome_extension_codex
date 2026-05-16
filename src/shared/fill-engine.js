(function fillEngineModule(App) {
  function tokenSet(value) {
    return new Set(App.dom.normalize(value).split(" ").filter(Boolean));
  }

  function jaccard(left, right) {
    const a = tokenSet(left);
    const b = tokenSet(right);
    if (!a.size || !b.size) return 0;
    let intersection = 0;
    for (const token of a) {
      if (b.has(token)) intersection += 1;
    }
    return intersection / (a.size + b.size - intersection);
  }

  function overlapScore(left, right, weight) {
    if (!left || !right) return 0;
    const normalizedLeft = App.dom.normalize(left);
    const normalizedRight = App.dom.normalize(right);
    if (!normalizedLeft || !normalizedRight) return 0;
    if (normalizedLeft === normalizedRight) return weight;
    if (normalizedLeft.includes(normalizedRight) || normalizedRight.includes(normalizedLeft)) {
      return weight * 0.82;
    }
    return Math.round(weight * jaccard(normalizedLeft, normalizedRight));
  }

  function optionOverlap(left = [], right = []) {
    if (!left.length || !right.length) return 0;
    const leftText = left.join(" ");
    const rightText = right.join(" ");
    return overlapScore(leftText, rightText, 8);
  }

  function scoreRule(rule, fieldFingerprint) {
    if (!rule.enabled) return 0;
    if (rule.profileId !== "*" && rule.profileId && rule.profileId !== fieldFingerprint.profileId) {
      return 0;
    }

    const saved = rule.fingerprint || {};
    let score = 0;
    if (saved.host === fieldFingerprint.host) score += 12;
    if (saved.pathPattern === fieldFingerprint.pathPattern) score += 8;
    if (saved.formSignature && saved.formSignature === fieldFingerprint.formSignature) score += 14;
    if (saved.inputKind === fieldFingerprint.inputKind) score += 15;
    if (saved.nearbyTextHash && saved.nearbyTextHash === fieldFingerprint.nearbyTextHash) score += 8;
    if (saved.domAnchorPath === fieldFingerprint.domAnchorPath) score += 10;

    score += overlapScore(saved.accessibleName, fieldFingerprint.accessibleName, 28);
    score += overlapScore(saved.fieldKey, fieldFingerprint.fieldKey, 18);
    score += overlapScore(saved.placeholder, fieldFingerprint.placeholder, 8);
    score += optionOverlap(saved.optionTexts, fieldFingerprint.optionTexts);

    return Math.min(100, Math.round(score));
  }

  function profileValue(profile, key) {
    if (!key) return "";
    if (profile.values && Object.prototype.hasOwnProperty.call(profile.values, key)) {
      return profile.values[key] || "";
    }
    if (profile.customValues && Object.prototype.hasOwnProperty.call(profile.customValues, key)) {
      return profile.customValues[key] || "";
    }
    return "";
  }

  function resolveRuleValue(rule, profile, fieldFingerprint) {
    if (rule.valueSource === "static") return rule.staticValue || "";
    if (rule.valueSource === "fake") {
      return App.fakeData.generate(rule.fakeType || "shortText", fieldFingerprint.domAnchorPath);
    }
    return profileValue(profile, rule.valueKey);
  }

  function optionMatches(optionText, desiredValue) {
    const option = App.dom.normalize(optionText);
    const desired = App.dom.normalize(desiredValue);
    if (!option || !desired) return false;
    if (option === desired) return true;
    if (option.includes(desired) || desired.includes(option)) return true;
    const yes = /^(yes|y|true|enabled|checked|agree)/;
    const no = /^(no|n|false|disabled|unchecked|do not)/;
    return (yes.test(option) && yes.test(desired)) || (no.test(option) && no.test(desired));
  }

  function setNativeValue(element, value) {
    const property = element.isContentEditable ? "textContent" : "value";
    if (property === "value") {
      const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value");
      if (descriptor?.set) descriptor.set.call(element, value);
      else element.value = value;
    } else {
      element.textContent = value;
    }
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    element.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  function fillSelect(element, value) {
    const option = [...element.options].find((item) =>
      optionMatches(`${item.textContent} ${item.value}`, value)
    );
    if (!option) return false;
    element.value = option.value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function fillRadio(element, value) {
    const radios = element.name
      ? [...document.querySelectorAll(`input[type="radio"][name="${CSS.escape(element.name)}"]`)]
      : [element];
    const match = radios.find((radio) =>
      optionMatches(`${App.dom.accessibleName(radio)} ${radio.value}`, value)
    );
    if (!match) return false;
    match.checked = true;
    match.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    match.dispatchEvent(new Event("input", { bubbles: true }));
    match.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function fillCheckbox(element, value) {
    const normalized = App.dom.normalize(value);
    element.checked = /^(yes|y|true|checked|agree|enabled|1)$/.test(normalized);
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function fillElement(element, value) {
    const kind = App.dom.inputKind(element);
    if (kind === "select") return fillSelect(element, value);
    if (kind === "radio") return fillRadio(element, value);
    if (kind === "checkbox") return fillCheckbox(element, value);
    setNativeValue(element, value);
    return true;
  }

  function findMatches({ fields, rules, profile, threshold = App.constants.matchThreshold }) {
    return fields
      .map((element, index) => {
        const fingerprint = {
          ...App.dom.fingerprint(element),
          profileId: profile.id
        };
        let best = null;
        for (const rule of rules) {
          const score = scoreRule(rule, fingerprint);
          if (!best || score > best.score) {
            best = { rule, score };
          }
        }
        if (!best || best.score < threshold) return null;
        const value = resolveRuleValue(best.rule, profile, fingerprint);
        if (!value) return null;
        return {
          id: `match_${index}`,
          element,
          fingerprint,
          rule: best.rule,
          score: best.score,
          value,
          label: fingerprint.accessibleName || fingerprint.fieldKey || "(unlabeled field)",
          inputKind: fingerprint.inputKind
        };
      })
      .filter(Boolean);
  }

  App.fillEngine = {
    scoreRule,
    resolveRuleValue,
    fillElement,
    findMatches
  };
})(globalThis.ApplyPilot);
