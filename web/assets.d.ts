// The build bundles CSV fixtures as text (esbuild loader `.csv: text`).
declare module '*.csv' {
  const text: string;
  export default text;
}
