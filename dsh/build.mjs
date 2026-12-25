import { build } from "esbuild"
import tailwind from "@tailwindcss/postcss"
import postcss from "postcss"
import { mkdir, copyFile, readFile, readdir, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../", import.meta.url))
const output = root + "dist/traca/"
const { name } = JSON.parse(await readFile(root + "dsh/package.json", "utf8"))
await mkdir(output + "locale", { recursive: true })
await Promise.all(
  ["package.json", "cordis.patch.yml", "locale/zh.json", "locale/en.json", "README.md"].map((f) =>
    copyFile(root + "dsh/" + f, output + f),
  ),
)
await copyFile(root + "assets/yanji.svg", output + "icon.svg")

// Tailwind rules, including its base styles, live exclusively under the plugin.
const from = root + "dsh/theme.css"
const { css } = await postcss([tailwind({ base: root, optimize: true })]).process(
  await readFile(from, "utf8"),
  { from },
)
const scoped = postcss.parse(css)
scoped.walkRules((node) => {
  if (node.selector.includes(":root")) node.selector = ".traca"
})
const cssText = "@scope (.traca-root) {" + scoped.toString() + "}"
const options = {
  bundle: true,
  absWorkingDir: root,
  target: "es2022",
  charset: "utf8",
  legalComments: "none",
}
await copyFile(root + "dsh/index.js", output + "index.js")
const { metafile } = await build({
  ...options,
  metafile: true,
  entryPoints: ["dsh/client.jsx"],
  platform: "browser",
  format: "cjs",
  external: ["react", "react-dom"],
  jsx: "automatic",
  tsconfigRaw: { compilerOptions: { jsxImportSource: "react" } },
  minify: true,
  define: { TRACA_STYLES: JSON.stringify(cssText) },
  loader: { ".css": "text", ".svg": "dataurl" },
  banner: {
    js:
      "window.__ModuleLoader__.load({id:" +
      JSON.stringify(name) +
      ",factory(require){const module = { exports: {} };",
  },
  footer: { js: "return module.exports; }});" },
  outfile: output + "client.js",
})
const packages = new Set(["tailwindcss"])
for (const [file, chunk] of Object.entries(metafile.outputs).flatMap(([, output]) =>
  Object.entries(output.inputs),
)) {
  if (!chunk.bytesInOutput) continue
  const name = file.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1]
  if (name) packages.add(name)
}
const notices = ["# shadcn/ui", await readFile(root + "dsh/ui/LICENSE.md", "utf8")]
for (const dependency of [...packages].sort()) {
  const dir = root + "node_modules/" + dependency + "/"
  const license = (await readdir(dir)).find((f) => /^licen[cs]e(\..*)?$/i.test(f))
  if (!license) throw Error("Missing license for " + dependency)
  notices.push("## " + dependency, await readFile(dir + license, "utf8"))
}
await writeFile(output + "THIRD-PARTY-NOTICES.md", notices.join("\n\n"))
