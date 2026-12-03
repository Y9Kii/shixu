import {
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  type ReactNode,
  type ReactPortal,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import "./overlay.css";

export type OverlayVariant = "sheet" | "dialog";

export interface OverlaySurfaceProps {
  open: boolean;
  title: string;
  variant: OverlayVariant;
  onClose: () => void;
  children: ReactNode;
  dismissOnBackdrop?: boolean;
  closeLabel?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  className?: string;
}

interface OverlayEntry {
  panel: HTMLElement;
  previousFocus: Element | null;
  focusDefault: () => void;
  zIndex: number;
}

const baseZIndex = 60;
const activeOverlays: OverlayEntry[] = [];

function rebaseNextOpener(entry: OverlayEntry, index: number) {
  const next = activeOverlays[index + 1];
  // An overlay can outlive the panel that held its trigger.
  if (next && entry.panel.contains(next.previousFocus)) next.previousFocus = entry.previousFocus;
}

function isVisible(control: HTMLElement) {
  if (control.checkVisibility) return control.checkVisibility({ visibilityProperty: true });
  if (getComputedStyle(control).visibility !== "visible") return false;
  for (let node: HTMLElement | null = control; node; node = node.parentElement) {
    if (getComputedStyle(node).display === "none") return false;
  }
  return true;
}

function keepTabInside(event: KeyboardEvent, panel: HTMLElement) {
  const controls = Array.from(panel.querySelectorAll<HTMLElement>(
    'button, input:not([type="hidden"]), textarea, select, summary, a[href], [tabindex]',
  )).filter(control =>
    (control.tabIndex >= 0 || control.matches("summary:not([tabindex])")) &&
    !control.matches(":disabled") &&
    !control.closest("[hidden], [inert]") &&
    (!control.closest("details:not([open])") || control.matches("details:not([open]) > summary")) &&
    isVisible(control),
  );
  const first = controls[0];
  const last = controls.at(-1);
  const active = document.activeElement;
  if (!controls.some(control => control === active) || active === (event.shiftKey ? first : last)) {
    event.preventDefault();
    ((event.shiftKey ? last : first) ?? panel).focus();
  }
}

export function useOverlayLifecycle({
  open,
  portalOwner,
  layer,
  panel,
  onClose,
  focusTarget,
  returnFocusRef,
}: {
  open: boolean;
  portalOwner: Element | null;
  layer: RefObject<HTMLElement | null>;
  panel: RefObject<HTMLElement | null>;
  onClose: () => void;
  focusTarget: () => HTMLElement | null | undefined;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const registration = useRef<OverlayEntry | null>(null);
  const close = useEffectEvent(onClose);
  const focusInside = useEffectEvent((dialog: HTMLElement) => {
    const target = focusTarget();
    if (target && dialog.contains(target)) target.focus({ preventScroll: true });
    if (!dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true });
  });

  useLayoutEffect(() => {
    const dialog = panel.current;
    if (!open || !dialog) return;
    const top = activeOverlays.at(-1);
    const entry: OverlayEntry = {
      panel: dialog,
      previousFocus: returnFocusRef?.current ?? document.activeElement,
      focusDefault: () => focusInside(entry.panel),
      zIndex: top ? top.zIndex + 1 : baseZIndex,
    };
    registration.current = entry;
    activeOverlays.push(entry);
    document.body.classList.add("overlay-open");
    entry.focusDefault();

    const keepFocusInside = (event: FocusEvent) => {
      if (activeOverlays.at(-1) !== entry) return;
      if (event.target instanceof Node && !entry.panel.contains(event.target)) entry.focusDefault();
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || activeOverlays.at(-1) !== entry) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
      if (event.key === "Tab") keepTabInside(event, entry.panel);
    };
    document.addEventListener("focusin", keepFocusInside);
    document.addEventListener("keydown", keydown);
    return () => {
      document.removeEventListener("focusin", keepFocusInside);
      document.removeEventListener("keydown", keydown);
      registration.current = null;
      const index = activeOverlays.indexOf(entry);
      if (index === -1) return;
      const wasTop = index === activeOverlays.length - 1;
      rebaseNextOpener(entry, index);
      activeOverlays.splice(index, 1);
      document.body.classList.toggle("overlay-open", activeOverlays.length > 0);
      if (!wasTop) return;
      if (entry.previousFocus instanceof HTMLElement && entry.previousFocus.isConnected) {
        entry.previousFocus.focus({ preventScroll: true });
      }
      const remaining = activeOverlays.at(-1);
      if (remaining && !remaining.panel.contains(document.activeElement)) remaining.focusDefault();
    };
  }, [open, panel, returnFocusRef]);

  useLayoutEffect(() => {
    if (!open) {
      layer.current?.style.removeProperty("z-index");
      return;
    }
    const entry = registration.current;
    const dialog = panel.current;
    if (!entry || !dialog || !layer.current) return;
    if (entry.panel !== dialog) {
      rebaseNextOpener(entry, activeOverlays.indexOf(entry));
      entry.panel = dialog;
    }
    layer.current.style.zIndex = String(entry.zIndex);
    if (activeOverlays.at(-1) === entry && !dialog.contains(document.activeElement)) entry.focusDefault();
  }, [open, portalOwner, layer, panel]);

  return () => registration.current !== null && activeOverlays.at(-1) === registration.current;
}

export function useOverlaySurface({
  open,
  title,
  variant,
  onClose,
  children,
  dismissOnBackdrop = true,
  closeLabel,
  initialFocusRef,
  className,
}: OverlaySurfaceProps): ReactPortal | null {
  const portalOwner = open ? document.querySelector(".app-frame") ?? document.body : null;
  const titleId = useId();
  const layer = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const isTopOverlay = useOverlayLifecycle({
    open, portalOwner, layer, panel, onClose,
    focusTarget: () => initialFocusRef?.current ?? closeButton.current,
  });

  if (!portalOwner) return null;
  return createPortal(
    <div className="overlay-layer" ref={layer}>
      <div className="overlay-backdrop" onPointerDown={event => {
        if (!isTopOverlay() || event.target !== event.currentTarget) return;
        event.preventDefault();
        if (dismissOnBackdrop) onClose();
      }} />
      <section className={`overlay-surface overlay-${variant}${className ? ` ${className}` : ""}`} ref={panel}
        role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <header>
          <h2 id={titleId}>{title}</h2>
          {closeLabel && <button ref={closeButton} type="button" className="text-button" onClick={onClose}>{closeLabel}</button>}
        </header>
        {children}
      </section>
    </div>,
    portalOwner,
  );
}

export function OverlaySurface(props: OverlaySurfaceProps): ReactPortal | null {
  return useOverlaySurface(props);
}
