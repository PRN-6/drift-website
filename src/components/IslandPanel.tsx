import { useLayoutEffect, useRef, useState } from "react";
import { coastalAudio } from "../engine/coastalAudio.ts";
import { destinations, islandAtlas, mapPosition, type Destination } from "../engine/coastalMap.ts";
import { portfolioSites, type PortfolioId } from "../engine/coastalLayout.ts";
import { CHANNELS, PRODUCTS } from "../portfolioData.ts";

export type IslandView = PortfolioId | "map";
interface IslandPanelProps {
  view: Exclude<IslandView, "projects">;
  player: { x: number; z: number; heading: number };
  close: () => void;
  travel: (destination: Destination) => void;
}

function IslandMap({ player, travel }: Pick<IslandPanelProps, "player" | "travel">) {
  const image = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const source = islandAtlas();
    const target = image.current!;
    target.width = source.width;
    target.height = source.height;
    target.getContext("2d")!.drawImage(source, 0, 0);
  }, []);
  return <>
    <div className="island-chart">
      <canvas ref={image} aria-label="Island coastline, rally trails, forest and northwest football pitch" />
      {destinations.map(site => (
        <button type="button" className="island-pin" key={site.id} data-site={site.id} style={mapPosition(site.x, site.z)}
          aria-label={`Travel to ${site.label}`} onClick={() => { coastalAudio.playEnter("travel"); travel(site); }}>
          <span>{site.label}</span>
        </button>
      ))}
      <img className="map-truck" src="/folio-env/player.webp" alt="Your truck"
        style={{ ...mapPosition(player.x, player.z), transform: `translate(-50%, -50%) rotate(${Math.PI / 2 - player.heading}rad)` }} />
    </div>
    <p className="map-help">Select a destination to travel there.</p>
  </>;
}

const CONTROL_GROUPS = [
  {
    heading: "Driving & Drift",
    rows: [
      { keys: ["W", "↑"], label: "Accelerate forward" },
      { keys: ["S", "↓"], label: "Brake & reverse" },
      { keys: ["A", "D"], label: "Steer left / right (or ← / →)" },
      { keys: ["SPACE"], label: "Handbrake slide & rally drift" },
      { keys: ["R"], label: "Respawn truck & reset props" },
    ],
  },
  {
    heading: "Explore & Controls",
    rows: [
      { keys: ["ENTER", "E"], label: "Open nearby area or click prompt" },
      { keys: ["M"], label: "Open island map & fast travel" },
      { keys: ["N"], label: "Mute / unmute world sound" },
      { keys: ["SCROLL"], label: "Zoom camera in & out" },
    ],
  },
] as const;

function Work() {
  const [active, setActive] = useState(PRODUCTS[0]);
  return <>
    <div className="work-picker">
      {PRODUCTS.map(product => <button type="button" key={product.id} aria-pressed={active.id === product.id}
        onClick={() => { coastalAudio.playClick(); setActive(product); }}>{product.name}</button>)}
    </div>
    <article className="work-summary" aria-live="polite">
      <h3>{active.tagline}</h3>
      <p>{active.summary}</p>
      <ul>{active.highlights.map(point => <li key={point}>{point}</li>)}</ul>
    </article>
  </>;
}

export function IslandPanel({ view, player, close, travel }: IslandPanelProps) {
  const modal = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const title = view === "map" ? "Island map" : portfolioSites.find(site => site.id === view)?.label;
  const handleClose = () => {
    coastalAudio.playClick();
    close();
  };
  return (
    <dialog className={`island-dialog island-${view}`} ref={modal} aria-labelledby="island-title"
      onCancel={event => { event.preventDefault(); handleClose(); }}
      onClick={event => { if (event.target === event.currentTarget) handleClose(); }}>
      <section>
        <header>
          <h2 id="island-title">{title}</h2>
          <button type="button" aria-label="Close" onClick={handleClose}>&times;</button>
        </header>
        {view === "map" && <IslandMap player={player} travel={travel} />}
        {view === "work" && <Work />}
        {view === "about" && <article className="work-summary">
          <h3>Prinson Royal Nazareth</h3>
          <p>I’m a developer who builds tools for other developers. My projects include a 3D codebase explorer, a local voice assistant and a coding agent.</p>
          <p>I care about clean code, thoughtful typography and self-hosted software that keeps you in control of your data.</p>
          <a className="island-link" href="https://github.com/PRN-6" target="_blank" rel="noopener noreferrer">
            Explore my GitHub <span aria-hidden="true">↗</span>
          </a>
        </article>}
        {view === "contact" && <div className="island-links">
          {CHANNELS.map(item => (
            <a className="island-link" key={item.id} href={item.href} target={item.id === "email" ? "_self" : "_blank"} rel="noopener noreferrer">
              <span><small>{item.label}</small>{item.handle}</span><span aria-hidden="true">↗</span>
            </a>
          ))}
        </div>}
        {view === "controls" && <div className="controls-panel">
          {CONTROL_GROUPS.map(group => (
            <div className="controls-group" key={group.heading}>
              <h3>{group.heading}</h3>
              <ul className="controls-list">
                {group.rows.map(row => (
                  <li key={row.label}>
                    <span className="controls-keycaps">
                      {row.keys.map(k => <kbd key={k}>{k}</kbd>)}
                    </span>
                    <span className="controls-action">{row.label}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>}
      </section>
    </dialog>
  );
}
