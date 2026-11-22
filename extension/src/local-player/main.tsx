import { createRoot } from "react-dom/client";

import { LocalPlayerApp } from "./LocalPlayerApp";
import "../sidepanel/styles.css";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("LinguaPlay local player root element is missing.");

createRoot(root).render(<LocalPlayerApp />);
