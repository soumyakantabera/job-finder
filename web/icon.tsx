// Small line icons drawn on a 16 by 16 grid.
const PATHS = {
  refresh: 'M13.5 8a5.5 5.5 0 1 1-1.6-3.9L13.5 5.7M13.5 2.5v3.2h-3.2',
  save: 'M4 2.5h8v11L8 10.5l-4 3z',
  sent: 'M14 2 7 9M14 2 9.5 14 7 9 2 6.5z',
  skip: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM4.1 4.1l7.8 7.8',
  read: 'M8 4.5C6.5 3.3 4.5 3 2 3v9.5c2.5 0 4.5.3 6 1.5 1.5-1.2 3.500-1.500 6-1.500V3c-2.500 0-4.500.3-6 1.500zM8 4.500V14',
  hide: 'M4 10l4-4 4 4',
  more: 'M4 6l4 4 4-4',
  copy: 'M5.500 5.500h8v8h-8zM3.500 10.500h-1v-8h8v1',
  check: 'M3 8.500l3.500 3.500L13 4.500',
  download: 'M8 2.500v8M4.500 7.500 8 11l3.500-3.500M2.500 13.500h11',
  home: 'M2.5 7.5 8 2.5l5.5 5v6h-4V10h-3v3.5h-4z',
  undo: 'M6 3 3 6l3 3M3 6h6a4 4 0 0 1 0 8H6',
  list: 'M5.500 4h8M5.500 8h8M5.500 12h8M2.500 4h.01M2.500 8h.01M2.500 12h.01',
  star: 'M8 2l1.800 3.900 4.200.5-3.100 2.900.8 4.200L8 11.400l-3.700 2.100.8-4.200L2 6.400l4.200-.5z',
  closed: 'M2.500 3h11v3h-11zM3.500 6v7h9V6M6.500 8.500h3',
  search: 'M7 2.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zM10.300 10.300l3.200 3.200',
  history: 'M8 2.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11zM8 5v3l2 1.500',
  open: 'M6.500 3.500h-4v10h10v-4M9.500 2.500h4v4M13.500 2.500l-6 6',
  close: 'M4.5 4.5l7 7M11.5 4.5l-7 7',
  enter: 'M2.500 8h8M7.500 5l3 3-3 3M9.500 2.500h4v11h-4',
};
export type IconName = keyof typeof PATHS;
export const Icon = ({ n, spin }: { n: IconName; spin?: boolean }) => <svg className={spin ? 'i spin' : 'i'} viewBox="0 0 16 16" aria-hidden="true"><path d={PATHS[n]} /></svg>;
