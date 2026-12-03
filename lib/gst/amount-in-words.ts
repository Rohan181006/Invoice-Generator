const ones = [
  "Zero",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowHundred(value: number): string {
  if (value < 20) {
    return ones[value] ?? "";
  }
  const ten = Math.floor(value / 10);
  const remainder = value % 10;
  return remainder === 0 ? (tens[ten] ?? "") : `${tens[ten]} ${ones[remainder]}`;
}

function belowThousand(value: number): string {
  if (value < 100) {
    return belowHundred(value);
  }
  const hundred = Math.floor(value / 100);
  const remainder = value % 100;
  return remainder === 0
    ? `${ones[hundred]} Hundred`
    : `${ones[hundred]} Hundred ${belowHundred(remainder)}`;
}

function indianWords(value: number): string {
  let remaining = value;
  const parts: string[] = [];

  const crore = Math.floor(remaining / 10000000);
  remaining %= 10000000;
  const lakh = Math.floor(remaining / 100000);
  remaining %= 100000;
  const thousand = Math.floor(remaining / 1000);
  remaining %= 1000;

  if (crore > 0) {
    parts.push(`${belowThousand(crore)} Crore`);
  }
  if (lakh > 0) {
    parts.push(`${belowHundred(lakh)} Lakh`);
  }
  if (thousand > 0) {
    parts.push(`${belowHundred(thousand)} Thousand`);
  }
  if (remaining > 0) {
    parts.push(belowThousand(remaining));
  }

  return parts.join(" ") || "Zero";
}

export function amountInWords(paise: number): string {
  const total = Math.max(0, Math.floor(paise));
  const rupees = Math.floor(total / 100);
  const paisePart = total % 100;
  const words = indianWords(rupees);

  if (paisePart === 0) {
    return `Rupees ${words} Only`;
  }
  return `Rupees ${words} and ${belowHundred(paisePart)} Paise Only`;
}
