"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import Icon from "./Icon";

/** Goes back to wherever you came from (inbox, review or calendar); opened from a link, it goes to the calendar. */
export default function BackLink() {
  const router = useRouter();
  return (
    <Link
      href="/calendar"
      className="back"
      onClick={(e) => {
        if (window.history.length > 1 && document.referrer.startsWith(location.origin)) {
          e.preventDefault();
          router.back();
        }
      }}
    >
      <Icon name="back" />
      Back
    </Link>
  );
}
