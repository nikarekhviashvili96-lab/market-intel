"use client";

// shadcn/ui Tooltip (new-york style, Tailwind 4) on Radix; no animation library, so it appears without a transition.
//
// A finger's tap (the owner's order of 2026-12-28; SPEC-0008 REQ-805). Radix opens a tooltip on hover and on keyboard
// focus only: on a touch screen its trigger closes at the press and again at the click, so a tap showed nothing. Here
// the open state is held by this wrapper, and a trigger that is a <button> is a switch for the finger: a tap opens the
// text, a second tap closes it, a press anywhere else closes it, and Escape, a scroll and the loss of focus close it as
// before (Radix). The mouse and the keyboard are untouched. A trigger that is not a button — the "stale" badge inside a
// tile's link — is left as it was, so a tap on it still follows the link.
// For a screen reader the button says whether its text is open (aria-expanded), and while it is open Radix describes
// the button with it (aria-describedby → role="tooltip").
import * as React from "react";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

type Taps = {
  open: boolean;
  /** A finger's tap on the trigger sets the state; Radix's own close at the same click is not obeyed. */
  tap: (next: boolean) => void;
  trigger: React.RefObject<HTMLElement | null>;
};
const TapContext = React.createContext<Taps | null>(null);

function TooltipProvider({ delayDuration = 0, ...props }: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider data-slot="tooltip-provider" delayDuration={delayDuration} {...props} />;
}

function Tooltip({ open: openProp, defaultOpen, onOpenChange, ...props }: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  const [openState, setOpenState] = React.useState(defaultOpen ?? false);
  const open = openProp ?? openState;
  const trigger = React.useRef<HTMLElement | null>(null);
  /** True from a tap's click until that click has been handled: Radix closes on every click of the trigger. */
  const tapping = React.useRef(false);

  const set = React.useCallback(
    (next: boolean) => {
      setOpenState(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );
  const fromRadix = React.useCallback(
    (next: boolean) => {
      if (!next && tapping.current) return;
      set(next);
    },
    [set],
  );
  const tap = React.useCallback(
    (next: boolean) => {
      tapping.current = true;
      set(next);
      queueMicrotask(() => {
        tapping.current = false;
      });
    },
    [set],
  );

  // a press anywhere but on the trigger or on the text closes it: on a phone nothing else would (no pointer leaves,
  // and a tap on plain text does not always take the focus away)
  React.useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (trigger.current?.contains(target) || target.closest('[data-slot="tooltip-content"]')) return;
      set(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open, set]);

  const taps = React.useMemo(() => ({ open, tap, trigger }), [open, tap]);
  return (
    <TooltipProvider>
      <TapContext.Provider value={taps}>
        <TooltipPrimitive.Root data-slot="tooltip" open={open} onOpenChange={fromRadix} {...props} />
      </TapContext.Provider>
    </TooltipProvider>
  );
}

function TooltipTrigger({ onPointerDown, onPointerCancel, onClick, ...props }: React.ComponentProps<typeof TooltipPrimitive.Trigger>) {
  const taps = React.useContext(TapContext);
  // only a real button is a switch for the finger (Radix draws one itself unless the child takes its place)
  const child = props.children;
  const isButton = !props.asChild || (React.isValidElement(child) && child.type === "button");
  /** Whether the text was open when the finger came down — Radix closes it at that moment; null: no finger is down. */
  const wasOpen = React.useRef<boolean | null>(null);
  const tappable = isButton && taps !== null;
  return (
    <TooltipPrimitive.Trigger
      data-slot="tooltip-trigger"
      aria-expanded={tappable ? taps.open : undefined}
      {...props}
      ref={taps?.trigger as React.Ref<HTMLButtonElement> | undefined}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        wasOpen.current = tappable && event.pointerType !== "mouse" ? taps.open : null;
      }}
      onPointerCancel={(event) => {
        onPointerCancel?.(event);
        wasOpen.current = null; // the finger began a scroll: no click follows
      }}
      onClick={(event) => {
        onClick?.(event);
        const was = wasOpen.current;
        wasOpen.current = null;
        if (was !== null && taps) taps.tap(!was);
      }}
    />
  );
}

function TooltipContent({
  className,
  sideOffset = 4,
  children,
  ...props
}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        data-slot="tooltip-content"
        sideOffset={sideOffset}
        className={cn(
          "z-50 w-fit max-w-64 rounded-md bg-foreground px-3 py-1.5 text-xs text-balance text-background",
          className,
        )}
        {...props}
      >
        {children}
        <TooltipPrimitive.Arrow className="z-50 size-2.5 translate-y-[calc(-50%_-_2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground" />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
