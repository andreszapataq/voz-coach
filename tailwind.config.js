/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0a0a0a",
        paper: "#fafaf9",
        muted: "#737373",
        line: "#e5e5e5",
        accent: "#1d4ed8",
        good: "#0f6e56",
        warn: "#854f0b",
        bad: "#a32d2d",
      },
    },
  },
  plugins: [],
};
