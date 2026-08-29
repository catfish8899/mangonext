import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import DebugPanel from "./components/DebugPanel";
import "./index.css";

/** 根据 URL 参数决定渲染内容：?page=debug 时渲染调试页面 */
const page = new URLSearchParams(window.location.search).get("page");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {page === "debug" ? <DebugPanel /> : <App />}
  </React.StrictMode>,
);
