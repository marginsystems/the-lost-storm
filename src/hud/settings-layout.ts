export type ScheduleFrame = (paint: () => void) => void;

export function settingsLayout(schedule: ScheduleFrame, visible: () => boolean, fit: () => void, align: () => void): (tabsChanged: boolean) => void {
  let pending: boolean = false;
  let tabs: boolean = false;
  return (tabsChanged: boolean): void => {
    if (!visible()) return;
    tabs ||= tabsChanged;
    if (pending) return;
    pending = true;
    schedule((): void => {
      pending = false;
      const reposition: boolean = tabs;
      tabs = false;
      if (!visible()) return;
      if (reposition) align();
      fit();
    });
  };
}
