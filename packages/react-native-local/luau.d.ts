// `import counter from "./counter.luau"` gives the script's text, with the
// Metro setup in `metro.js` (`withUlana`).
declare module "*.luau" {
  const source: string;
  export default source;
}
