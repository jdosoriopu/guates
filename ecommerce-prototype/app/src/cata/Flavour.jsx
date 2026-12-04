import React from "react";
import { fillOf, labelOf } from "./wheel-logic.js";
import "./wheel.css";

export function Flavour({ id, as: Tag = "span", className, style, children, ...props }) {
  const fill = fillOf(id);
  if (!fill) return null;
  return (
    <Tag {...props} className={["cata-flavour", className].filter(Boolean).join(" ")} style={{ ...fill, ...style }}>
      {children ?? labelOf(id)}
    </Tag>
  );
}
