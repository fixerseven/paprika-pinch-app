"use client";

import { useLinkStatus } from "next/link";

/**
 * Put inside a Link: while the next screen is on its way, the button dims
 * and shows a small progress line, so a tap never looks ignored.
 */
export default function Pending() {
  const { pending } = useLinkStatus();
  return pending ? <span className="pending" aria-hidden /> : null;
}
