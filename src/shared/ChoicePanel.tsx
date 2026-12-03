import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useOverlayLifecycle } from "./OverlaySurface";
import "./select.css";

const openedEvent = "shixu-choice-open";
const mobileQuery = "(max-width: 600px)";
function isMobileViewport() {
  return typeof window.matchMedia === "function"
    ? window.matchMedia(mobileQuery).matches
    : window.innerWidth <= 600;
}
/** Shared themed surface and dismissal lifecycle for single and checkbox choices. */
export function useChoicePanel(disabled = false) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const initialFocus = useRef<"selected" | "first" | "last">("selected");
  const lastFocusedChoice = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({
    top: 0,
    left: 0,
    width: 280,
    height: 400,
  });
  const [mobile, setMobile] = useState(isMobileViewport);
  const visible = open && !disabled;
  const owner = visible
    ? trigger.current?.closest('[aria-modal="true"]') ?? trigger.current?.closest(".app-frame") ?? document.body
    : null;
  const isTopOverlay = useOverlayLifecycle({
    open: visible && mobile,
    portalOwner: owner,
    layer,
    panel,
    onClose: () => setOpen(false),
    returnFocusRef: trigger,
    focusTarget: () => {
      const active = document.activeElement;
      return active instanceof HTMLElement && panel.current?.contains(active)
        ? active
        : revealInitialChoice();
    },
  });
  function close(restore = true) {
    setOpen(false);
    if (!mobile && restore && trigger.current?.isConnected && !trigger.current.disabled)
      trigger.current.focus({ preventScroll: true });
  }
  function show(focus: "selected" | "first" | "last" = "selected") {
    initialFocus.current = focus;
    if (disabled) return;
    lastFocusedChoice.current = null;
    document.dispatchEvent(new CustomEvent(openedEvent, { detail: id }));
    setMobile(isMobileViewport());
    positionPanel();
    setOpen(true);
  }
  function positionPanel() {
    if (!trigger.current) return;
    const rect = trigger.current!.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, 280), window.innerWidth - 24);
    const below = window.innerHeight - rect.bottom - 16;
    const height = Math.min(400, Math.max(below, rect.top - 16));
    setPosition({
      top:
        below >= Math.min(240, height)
          ? rect.bottom + 6
          : Math.max(12, rect.top - height - 6),
      left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
      width,
      height,
    });
  }
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);
  useEffect(() => {
    const other = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== id) setOpen(false);
    };
    document.addEventListener(openedEvent, other);
    return () => document.removeEventListener(openedEvent, other);
  }, [id]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (
        !isMobileViewport() &&
        !panel.current?.contains(event.target as Node) &&
        !trigger.current?.contains(event.target as Node)
      )
        close(false);
    };
    const query =
      typeof window.matchMedia === "function"
        ? window.matchMedia(mobileQuery)
        : null;
    const resized = () => {
      const nextMobile = isMobileViewport();
      setMobile(nextMobile);
      if (!nextMobile) positionPanel();
    };
    const moved = (event: Event) => {
      // Focus/click can queue a document scroll after opening. Re-anchor rather
      // than dismissing; a mobile sheet remains attached to the viewport.
      const inside =
        event.target instanceof Node && panel.current?.contains(event.target);
      if (!inside && !isMobileViewport()) positionPanel();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", resized);
    window.addEventListener("scroll", moved, true);
    query?.addEventListener?.("change", resized);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", resized);
      window.removeEventListener("scroll", moved, true);
      query?.removeEventListener?.("change", resized);
    };
  }, [open]);
  function revealInitialChoice() {
    const selected = panel.current?.querySelector<HTMLElement>(
      '[aria-selected="true"]:not(:disabled), input:checked',
    );
    const options = Array.from(
      panel.current?.querySelectorAll<HTMLElement>(
        '[role="option"]:not(:disabled), input:not(:disabled)',
      ) ?? [],
    );
    const target =
      initialFocus.current === "last"
        ? options.at(-1)
        : initialFocus.current === "first"
          ? options[0]
          : (selected ?? options[0]);
    target?.scrollIntoView?.({ block: "nearest" });
    return target ?? panel.current?.querySelector<HTMLElement>("button:not(:disabled)");
  }
  useLayoutEffect(() => {
    if (!visible || mobile) return;
    // Leaving mobile releases the focus trap and can restore focus to the trigger.
    const previous = lastFocusedChoice.current;
    if (previous && panel.current?.contains(previous) && !previous.matches(":disabled")) {
      previous.focus({ preventScroll: true });
      previous.scrollIntoView?.({ block: "nearest" });
      return;
    }
    revealInitialChoice()?.focus({ preventScroll: true });
  }, [visible, mobile, owner]);
  function surface(children: ReactNode, label: string, dialog = false) {
    if (!owner) return null;
    return createPortal(
      <div
        className="choice-layer"
        data-mobile={mobile || undefined}
        ref={layer}
        onClick={(event) => event.stopPropagation()}
      >
        {mobile && <div className="overlay-backdrop" onPointerDown={(event) => {
          if (!isTopOverlay() || event.target !== event.currentTarget) return;
          event.preventDefault();
          close();
        }} />}
        <div
          className="choice-panel"
          id={id}
          ref={panel}
          tabIndex={-1}
          role={mobile || dialog ? "dialog" : undefined}
          aria-modal={mobile || undefined}
          aria-label={mobile || dialog ? label : undefined}
          onFocus={(event) => { lastFocusedChoice.current = event.target; }}
          style={
            {
              "--choice-top": `${position.top}px`,
              "--choice-left": `${position.left}px`,
              "--choice-width": `${position.width}px`,
              "--choice-height": `${position.height}px`,
            } as React.CSSProperties
          }
          onKeyDown={(event) => {
            if (event.key === "Escape" && !mobile) {
              event.preventDefault();
              event.stopPropagation();
              close();
            }
            if (event.key === "Tab") {
              if (!mobile) {
                close();
                return;
              }
              if (!isTopOverlay()) return;
              const items = Array.from(
                panel.current!.querySelectorAll<HTMLElement>(
                  "button:not(:disabled), input:not(:disabled)",
                ),
              );
              event.preventDefault();
              const current = items.indexOf(
                document.activeElement as HTMLElement,
              );
              items[
                (current + (event.shiftKey ? -1 : 1) + items.length) %
                  items.length
              ]?.focus({ preventScroll: true });
            }
          }}
        >
          <div className="choice-heading">
            <strong>{label}</strong>
            <button
              type="button"
              className="text-button"
              onClick={() => close()}
            >
              完成选择
            </button>
          </div>
          {children}
        </div>
      </div>,
      owner,
    );
  }
  return { id, trigger, panel, open: visible, show, close, surface };
}
