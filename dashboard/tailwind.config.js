/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        surface: {
          950: "#090b10",
          900: "#0f131a",
          800: "#171c26",
          700: "#222938"
        }
      }
    }
  },
  plugins: []
};
