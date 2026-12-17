const VERSION = /^\s*[v=]*\s*(\d+)(?:\.(\d+|x|X|\*))?(?:\.(\d+|x|X|\*))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?\s*$/;

interface Version {
  nums: number[];
  pre: string[];
  strict: boolean;
}

function parseVersion(name: string): Version | null {
  const m = VERSION.exec(name);
  if (!m) {
    return null;
  }
  const wild = (part: string | undefined) => part === undefined || /^[xX*]$/.test(part);
  return {
    nums: [m[1], m[2], m[3]].map((part) => (wild(part) ? 0 : Number(part))),
    pre: m[4] ? m[4].split(".") : [],
    strict: m[2] !== undefined && m[3] !== undefined && !wild(m[2]) && !wild(m[3]),
  };
}

function comparePre(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) {
    return a.length === 0 ? (b.length === 0 ? 0 : 1) : -1;
  }
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] === undefined || b[i] === undefined) {
      return a[i] === undefined ? -1 : 1;
    }
    const numeric = /^\d+$/.test(a[i]) && /^\d+$/.test(b[i]);
    const delta = numeric ? Number(a[i]) - Number(b[i]) : a[i] < b[i] ? -1 : a[i] > b[i] ? 1 : 0;
    if (delta !== 0) {
      return delta < 0 ? -1 : 1;
    }
  }
  return 0;
}

function compareVersion(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) {
    if (a.nums[i] !== b.nums[i]) {
      return a.nums[i] < b.nums[i] ? -1 : 1;
    }
  }
  return comparePre(a.pre, b.pre);
}

export function compareTags(a: string, b: string): number {
  const va = parseVersion(a);
  const vb = parseVersion(b);
  if (va && !vb) {
    return 1;
  }
  if (!va && vb) {
    return -1;
  }
  if (va && vb) {
    return compareVersion(vb, va) || (va.strict && !vb.strict ? -1 : 0) || (!va.strict && vb.strict ? 1 : 0);
  }
  return a.toLowerCase() < b.toLowerCase() ? -1 : 1;
}
