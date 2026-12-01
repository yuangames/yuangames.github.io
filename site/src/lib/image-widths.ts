/** srcset widths capped at the source: never upsample a cover just because a breakpoint asks. */
export const cappedWidths = (sourceWidth: number, steps: number[]) => {
  const widths = steps.filter((width) => width <= sourceWidth);
  return widths.length > 0 ? widths : [sourceWidth];
};
