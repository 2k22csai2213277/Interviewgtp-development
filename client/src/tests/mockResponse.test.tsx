import { act, render, screen } from "@testing-library/react";
import { vi, it, expect, afterEach } from "vitest";
import { MockResponsePanel } from "../components/mock/MockResponsePanel";
import type { MockStudioProps } from "../components/mock/MockStudio";

const panel = (send: () => void, answer: string, activity: number, voiceOnly = true, denied = false) => {
  const props = {
    answer,
    voiceOnly,
    activity,
    remainingSeconds: 90,
    onRespond: send,
    speech: { supported: true, listening: !denied, errorCode: denied ? "denied" : null }
  } as MockStudioProps;
  return <MockResponsePanel {...props} confirmEndOpen={false} />;
};
afterEach(() => vi.useRealTimers());
it("sends once after three seconds without new speech and ignores empty answers", () => {
  vi.useFakeTimers();
  const send = vi.fn();
  const view = render(panel(send, "", 0));
  expect(screen.queryByRole("textbox")).toBeNull();
  void act(() => vi.advanceTimersByTime(4000));
  expect(send).not.toHaveBeenCalled();
  view.rerender(panel(send, "First", 1));
  void act(() => vi.advanceTimersByTime(2000));
  view.rerender(panel(send, "First and second", 2));
  void act(() => vi.advanceTimersByTime(2999));
  expect(send).not.toHaveBeenCalled();
  void act(() => vi.advanceTimersByTime(2000));
  expect(send).toHaveBeenCalledOnce();
});
it.each([
  [true, true],
  [false, false]
])("keeps typed answers manual for voice=%s and denial=%s", (voice, denied) => {
  vi.useFakeTimers();
  const send = vi.fn();
  render(panel(send, "draft", 1, voice, denied));
  expect(screen.getByRole("textbox")).toHaveValue("draft");
  void act(() => vi.advanceTimersByTime(5000));
  expect(send).not.toHaveBeenCalled();
});
