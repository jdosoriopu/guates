// Loaded in the browser by cata-momentos.spec.js through the Vite dev server, to measure real strips.
import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { MomentStrips } from "../../src/cata/MomentStrips.jsx";

// The thresholds of moments.css, in ems of the segment's own text.
const WORD_EM = 10.5;
const FAMILY_EM = 5.75;

const shown = (el) => Boolean(el) && getComputedStyle(el).display !== "none";

export function mountStrips({ families, widths, sizes = ["phone", "room"] }) {
  const host = document.createElement("div");
  document.body.append(host);
  const moments = [{ moment: "caliente", people: 10, families }];
  flushSync(() =>
    createRoot(host).render(
      sizes.flatMap((size) =>
        widths.map((w) => (
          <div key={`${size}-${w}`} style={{ width: `${w}px` }} data-size={size}>
            <MomentStrips moments={moments} size={size} />
          </div>
        )),
      ),
    ),
  );
  return [...host.querySelectorAll(".cata-strip-seg")].map((seg) => {
    const box = seg.getBoundingClientRect();
    const count = seg.querySelector(".cata-strip-count");
    const countBox = count.getBoundingClientRect();
    const style = getComputedStyle(seg);
    const em = parseFloat(style.fontSize);
    // Container queries read the content box: the segment less its padding.
    const inner = seg.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const font = (el) => el && (({ fontFamily, fontWeight, fontSize }) => ({ fontFamily, fontWeight, fontSize: parseFloat(fontSize) }))(getComputedStyle(el));
    return {
      fonts: { family: font(seg.querySelector(".cata-strip-family")), count: font(count), word: font(seg.querySelector(".cata-strip-word")) },
      size: seg.closest("[data-size]").dataset.size,
      family: seg.querySelector(".cata-strip-family")?.textContent,
      width: box.width,
      inner,
      left: box.left,
      right: box.right,
      count: { width: countBox.width, left: countBox.left, right: countBox.right },
      countText: count.textContent.trim(),
      familyShown: shown(seg.querySelector(".cata-strip-family")),
      wordShown: shown(seg.querySelector(".cata-strip-word")),
      wordLimit: WORD_EM * em,
      familyLimit: FAMILY_EM * em,
    };
  });
}
