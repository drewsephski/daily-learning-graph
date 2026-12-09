import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "./components/ui/empty"
import "./index.css"
import { loadGraph } from "./lib/graph"

const root = createRoot(document.getElementById("root")!)

loadGraph().then(
  (graph) => root.render(<StrictMode><App graph={graph} /></StrictMode>),
  () =>
    root.render(
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyTitle className="text-lg font-bold">The graph data is missing</EmptyTitle>
          <EmptyDescription>Run <code>python3 scripts/build_graph.py</code> to create <code>graph/graph-data.js</code>, then reload this page.</EmptyDescription>
        </EmptyHeader>
      </Empty>,
    ),
)
