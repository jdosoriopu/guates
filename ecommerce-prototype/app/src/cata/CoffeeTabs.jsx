import React, { useEffect, useRef } from "react";
import { Cup } from "./Cup.jsx";

const KEYS = { ArrowRight: 1, ArrowLeft: -1 };

export function CoffeeTabs({ cups, current, onSelect, label, panelId }) {
  const listRef = useRef(null);
  const tabs = useRef({});

  // Scrolls only the row, never the page: scrollIntoView would also pull the page up to the tabs.
  useEffect(() => {
    const list = listRef.current;
    const el = tabs.current[current];
    if (!list || !el) return;
    // The row runs edge to edge with the page's gutter as its padding; a tab brought into view keeps that gutter.
    const pad = parseFloat(getComputedStyle(list).paddingLeft) || 0;
    const left = el.offsetLeft - pad;
    const right = el.offsetLeft + el.offsetWidth + pad;
    if (left < list.scrollLeft) list.scrollLeft = left;
    else if (right > list.scrollLeft + list.clientWidth) list.scrollLeft = right - list.clientWidth;
  }, [current]);

  const keyDown = (e) => {
    const index = cups.findIndex((c) => c.position === current);
    let next = null;
    if (e.key in KEYS) next = (index + KEYS[e.key] + cups.length) % cups.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = cups.length - 1;
    if (next === null) return;
    e.preventDefault();
    const position = cups[next].position;
    onSelect(position);
    tabs.current[position]?.focus();
  };

  return (
    <div ref={listRef} role="tablist" aria-label={label} className="cata-tabs" onKeyDown={keyDown}>
      {cups.map(({ position, picks }) => {
        const selected = position === current;
        return (
          <button
            key={position}
            ref={(el) => (tabs.current[position] = el)}
            type="button"
            role="tab"
            id={`cata-tab-${position}`}
            aria-selected={selected}
            aria-controls={panelId}
            aria-label={`Café ${position}`}
            tabIndex={selected ? 0 : -1}
            className="cata-tab"
            onClick={() => onSelect(position, { chosen: true })}
          >
            <span aria-hidden="true" className="cata-tab-cup">
              <Cup ids={picks} size={24} />
            </span>
            <span aria-hidden="true">Café {position}</span>
          </button>
        );
      })}
    </div>
  );
}
