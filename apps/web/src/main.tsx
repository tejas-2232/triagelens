import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { Layout } from "./Layout";
import { EvalCompare } from "./pages/EvalCompare";
import { EvalRunDetail } from "./pages/EvalRunDetail";
import { EvalRuns } from "./pages/EvalRuns";
import { TicketDetail } from "./pages/TicketDetail";
import { Tickets } from "./pages/Tickets";
import "./styles.css";

const router = createBrowserRouter([
  {
    path: "/",
    element: <Layout />,
    children: [
      { index: true, element: <Tickets /> },
      { path: "tickets/:id", element: <TicketDetail /> },
      { path: "evals", element: <EvalRuns /> },
      { path: "evals/runs/:id", element: <EvalRunDetail /> },
      { path: "evals/compare", element: <EvalCompare /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
