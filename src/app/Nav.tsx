"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import Icon from "./ui/Icon";

/** Two tabs. Review and sign-in are full screen, so they hide the bar. */
export default function Nav() {
  const path = usePathname();
  if (path === "/login" || path.startsWith("/review")) return null;
  const onCalendar = path.startsWith("/calendar");
  return (
    <nav className="tabs" aria-label="Screens">
      <Link href="/" className="tab" aria-current={!onCalendar ? "page" : undefined}>
        <Icon name="inbox" />
        Inbox
        <Pressed />
      </Link>
      <Link href="/calendar" className="tab" aria-current={onCalendar ? "page" : undefined}>
        <Icon name="calendar" />
        Calendar
        <Pressed />
      </Link>
    </nav>
  );
}

/** While a tab's screen is on its way, mark the tab at once, so the tap is seen even on a slow line. */
function Pressed() {
  const { pending } = useLinkStatus();
  return pending ? <span className="pressed" aria-hidden /> : null;
}
