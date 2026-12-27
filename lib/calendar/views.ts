export const VIEWS = { day: "Day", week: "Week", month: "Month" };
export type View = keyof typeof VIEWS;
export const isView = (value: string): value is View => Object.hasOwn(VIEWS, value);
