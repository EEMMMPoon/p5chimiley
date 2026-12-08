import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactNode } from "react";

const host = vi.hoisted(() => ({
  slots: [] as unknown[],
  cursor: 0,
  effects: [] as (() => void)[],
  load: vi.fn(),
}));
vi.mock("react", async importOriginal => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      const slots = host.slots,
        index = host.cursor++;
      if (!(index in slots))
        slots[index] = typeof initial === "function" ? initial() : initial;
      return [
        slots[index],
        (value: unknown) => {
          slots[index] =
            typeof value === "function" ? value(slots[index]) : value;
        },
      ];
    },
    useEffect: (effect: () => void | (() => void), deps: unknown[]) => {
      const index = host.cursor++;
      const previous = host.slots[index] as
        | { deps: unknown[]; cleanup?: () => void }
        | undefined;
      if (
        !previous ||
        deps.some((value, i) => !Object.is(value, previous.deps[i]))
      ) {
        const current: { deps: unknown[]; cleanup?: () => void } = { deps };
        host.slots[index] = current;
        host.effects.push(() => {
          previous?.cleanup?.();
          const cleanup = effect();
          if (cleanup) current.cleanup = cleanup;
        });
      }
    },
  };
});
vi.mock("../lib/staticDailyContent", async importOriginal => {
  const actual = await importOriginal<typeof import("../lib/staticDailyContent")>();
  return { ...actual, loadStaticPractice: host.load };
});
import DailyPractice, {
  DailyPracticeSet,
  DailySchedule,
} from "./DailyPractice";
import { mockDailyResponse } from "../lib/dailyPractice.mock";
import { hongKongDate } from "@shared/dailyReading";

interface ElementView {
  type: unknown;
  props: Record<string, unknown> & { children?: ReactNode };
}
function elements(node: ReactNode): ElementView[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as unknown as ElementView;
  return [element, ...elements(element.props.children)];
}
const render = () => {
  host.cursor = 0;
  return DailyPractice();
};
const flushEffects = () => {
  const pending = host.effects.splice(0);
  pending.forEach(effect => effect());
};
const settle = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
function changeDate(tree: ReactNode, date: string) {
  const input = elements(tree).find(
    element => element.props.id === "daily-practice-date"
  )!;
  (input.props.onChange as (event: { target: { value: string } }) => void)({
    target: { value: date },
  });
}
function reload(tree: ReactNode) {
  const button = elements(tree).find(
    element =>
      element.type === "button" &&
      Array.isArray(element.props.children) &&
      element.props.children.includes("重新讀取")
  )!;
  (button.props.onClick as () => void)();
}
function fixture() {
  host.slots = [];
  host.cursor = 0;
  host.effects = [];
  vi.stubGlobal("window", {
    setInterval: vi.fn(() => 1),
    clearInterval: vi.fn(),
  });
  const pending: {
    date: string;
    signal: AbortSignal;
    resolve: (value: unknown) => void;
  }[] = [];
  const load = host.load.mockReset().mockImplementation(
    (date: string, signal: AbortSignal) =>
      new Promise(resolve =>
        pending.push({ date, signal, resolve })
      )
  );
  const deliver = (index: number, date: string) =>
    pending[index].resolve({
      ...mockDailyResponse(date),
      staticInfo: {
        latestContentDate: date,
        generatedAt: `${date}T01:35:00.000Z`,
      },
    });
  return { pending, load, deliver };
}
afterEach(() => {
  host.slots.forEach(slot => {
    if (slot && typeof slot === "object" && "cleanup" in slot)
      (slot.cleanup as (() => void) | undefined)?.();
  });
  vi.unstubAllGlobals();
});

describe("每日頁日期及revision競態保護", () => {
  it("切換日期立即隱藏原題、取消舊request，晚回應不能復活舊日期", async () => {
    const { pending, deliver, load } = fixture();
    const today = hongKongDate();
    let tree = render();
    flushEffects();
    deliver(0, today);
    await settle();
    tree = render();
    expect(
      elements(tree).find(e => e.type === DailyPracticeSet)?.props.date
    ).toBe(today);
    changeDate(tree, "2026-12-06");
    tree = render();
    expect(elements(tree).some(e => e.type === DailyPracticeSet)).toBe(false);
    flushEffects();
    expect(pending[0].signal.aborted).toBe(true);
    changeDate(tree, "2026-12-05");
    tree = render();
    flushEffects();
    expect(pending[1].signal.aborted).toBe(true);
    deliver(2, "2026-12-05");
    await settle();
    tree = render();
    expect(
      elements(tree).find(e => e.type === DailyPracticeSet)?.props.date
    ).toBe("2026-12-05");
    deliver(1, "2026-12-06");
    await settle();
    tree = render();
    expect(
      elements(tree).find(e => e.type === DailyPracticeSet)?.props.date
    ).toBe("2026-12-05");
    expect(load).toHaveBeenCalledTimes(3);
  });
  it("重讀同一日期以revision即刻隱藏旧題，只有本次成功回應才能重新顯示", async () => {
    const { pending, deliver } = fixture();
    const today = hongKongDate();
    let tree = render();
    flushEffects();
    deliver(0, today);
    await settle();
    tree = render();
    expect(elements(tree).some(e => e.type === DailyPracticeSet)).toBe(true);
    reload(tree);
    tree = render();
    expect(elements(tree).some(e => e.type === DailyPracticeSet)).toBe(false);
    expect(
      elements(tree).find(e => e.type === DailySchedule)?.props.info
    ).toBeUndefined();
    flushEffects();
    expect(pending[0].signal.aborted).toBe(true);
    // A stale success cannot make the previous revision visible while the reload is pending.
    expect(elements(render()).some(e => e.type === DailyPracticeSet)).toBe(
      false
    );
    deliver(1, today);
    await settle();
    tree = render();
    expect(
      elements(tree).find(e => e.type === DailyPracticeSet)?.props.date
    ).toBe(today);
  });
  it("回傳不同日期顯示error不顯示任何題組", async () => {
    const { deliver } = fixture();
    let tree = render();
    flushEffects();
    deliver(0, "2026-12-06");
    await settle();
    tree = render();
    expect(elements(tree).some(e => e.type === DailyPracticeSet)).toBe(false);
    const alert = elements(tree).find(e => e.props.role === "alert");
    expect(alert).toBeDefined();
    const paragraphs = elements(alert!.props.children)
      .filter(e => e.type === "p")
      .map(e => e.props.children);
    expect(paragraphs.join("")).toContain("靜態練習返回的日期與所選日期不同");
  });
});
