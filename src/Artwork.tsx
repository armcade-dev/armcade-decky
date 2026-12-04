import { DialogButton, Dropdown, Field, Focusable, GamepadEvent, TextField } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import { applyBest, applyImage, matchImages, searchMatches } from "./artwork";
import type { Images } from "./artwork";
import { SLOTS, usable } from "./artworkPick";
import type { Image, Kind, Match } from "./artworkPick";
import * as cli from "./cli";
import { Loading, SubPage } from "./common";
import { ToneIcon } from "./icons";
import { language, nameOf, t } from "./i18n";
import { armcadeGame } from "./steam";
import { stepTab, Tabs } from "./Tabs";

// How long after the last key a typed name is searched for.
const TYPING_MS = 500;

// How each kind is laid out: tiles per row, and the shape Steam shows it in.
const LAYOUT: Record<Kind, { columns: number; ratio: string }> = {
  capsule: { columns: 6, ratio: "2 / 3" },
  header: { columns: 3, ratio: "920 / 430" },
  hero: { columns: 2, ratio: "1920 / 620" },
  logo: { columns: 4, ratio: "16 / 9" },
};

interface Game {
  name: string; // as the page is titled: the shortcut's
  title: string; // what is searched for at first: the CLI's title, cleaner than a name the user edited
  system?: string;
}

// A game's artwork, chosen: the games a search finds (its platform's first), and of the one picked every image
// there is, by kind, to put any of them in Steam.
export function ArtworkPage({ appid }: { appid: number }) {
  const [game, setGame] = useState<Game | null | undefined>(); // null: not one of Armcade's
  useEffect(() => {
    (async () => {
      const shortcut = await armcadeGame(await cli.cliPath(), appid);
      if (!shortcut) return setGame(null);
      const detail = await cli.gamesShow(shortcut.path);
      setGame({
        name: shortcut.name,
        title: (detail.ok && detail.data.title) || shortcut.name,
        system: detail.ok ? detail.data.system : undefined,
      });
    })();
  }, [appid]);
  return (
    <SubPage title={game ? t("artwork.title", { name: game.name }) : t("game.artwork")}>
      {game === undefined && <Loading />}
      {game === null && <Field focusable description={t("artwork.no_matches")} />}
      {game && <Picker appid={appid} game={game} />}
    </SubPage>
  );
}

function Picker({ appid, game }: { appid: number; game: Game }) {
  const [query, setQuery] = useState(game.title);
  const [matches, setMatches] = useState<Match[] | undefined>();
  const [match, setMatch] = useState<number | undefined>();
  const [images, setImages] = useState<Images | null | undefined>(); // null: could not be read
  const [kind, setKind] = useState<Kind>("capsule");
  const [applied, setApplied] = useState<Partial<Record<Kind, string>>>({}); // the image put in Steam, by kind
  const [applying, setApplying] = useState<string | undefined>(); // an image's url, or "all"
  const [failed, setFailed] = useState(false);

  // A search or a list of images that arrives after a newer one was asked for is dropped.
  const searching = useRef(0);
  const first = useRef(true); // the game's own title is searched at once; a typed one when the typing stops
  useEffect(() => {
    const turn = ++searching.current;
    const title = query.trim() || game.title;
    const timer = setTimeout(
      async () => {
        setMatches(undefined);
        const found = await searchMatches(title, game.system);
        if (turn !== searching.current) return;
        setMatches(found);
        setMatch(found[0]?.id);
      },
      first.current ? 0 : TYPING_MS,
    );
    first.current = false;
    return () => clearTimeout(timer);
  }, [query]);
  const reading = useRef(0);
  useEffect(() => {
    const turn = ++reading.current;
    setImages(undefined);
    setApplied({});
    if (match === undefined) return;
    matchImages(match).then(
      (found) => turn === reading.current && setImages(found),
      () => turn === reading.current && setImages(null),
    );
  }, [match]);

  const tiles = (k: Kind) => {
    const slot = SLOTS.find((s) => s.kind === k)!;
    return images ? usable(images[slot.source], slot, language()) : [];
  };
  const tabs = SLOTS.map((slot) => ({
    id: slot.kind as string,
    label: t(`artwork.kind.${slot.kind}`),
    count: tiles(slot.kind).length,
  }));

  // The tiles in focus go away with their tab: after a move with the bumpers the new tab's first one takes it.
  const grid = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    grid.current?.querySelector<HTMLElement>("button")?.focus();
  }, [kind]);
  const bumpers = (e: GamepadEvent) => {
    const next = stepTab(tabs, kind, e);
    if (!next) return;
    refocus.current = !!grid.current?.contains(grid.current.ownerDocument.activeElement);
    setKind(next.id as Kind);
  };

  // Applying keeps the page open: a game usually wants more than one kind chosen.
  const run = async (what: string, work: () => Promise<Partial<Record<Kind, string>>>) => {
    if (applying) return;
    setApplying(what);
    setFailed(false);
    try {
      setApplied({ ...applied, ...(await work()) });
    } catch (e) {
      console.warn("Armcade: artwork for", game.name, e);
      setFailed(true);
    }
    setApplying(undefined);
  };
  const apply = (image: Image) =>
    run(image.url, async () => {
      await applyImage(appid, image, kind);
      return { [kind]: image.url };
    });
  const applyAll = () =>
    run("all", async () => {
      const set = await applyBest(appid, images!, language());
      return Object.fromEntries(Object.entries(set).map(([k, image]) => [k, image.url]));
    });

  const { columns, ratio } = LAYOUT[kind];
  const shown = tiles(kind);
  const rows = Array.from({ length: Math.ceil(shown.length / columns) }, (_, i) =>
    shown.slice(i * columns, (i + 1) * columns),
  );
  const label = (m: Match) => (m.system ? `${m.name} · ${nameOf("system", m.system)}` : m.name);

  return (
    <Focusable onButtonDown={bumpers}>
      <Focusable flow-children="horizontal" style={{ display: "flex", gap: "8px", alignItems: "center" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <TextField
            {...({ placeholder: t("artwork.search") } as object)}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
        </div>
        <div style={{ width: "42%" }}>
          <Dropdown
            disabled={!matches?.length}
            strDefaultLabel={t(matches === undefined ? "loading" : "artwork.no_matches")}
            rgOptions={(matches ?? []).map((m) => ({ data: m.id, label: label(m) }))}
            selectedOption={match}
            onChange={(o) => setMatch(o.data)}
          />
        </div>
        <DialogButton
          style={{ width: "auto", minWidth: 0, flexShrink: 0 }}
          disabled={!images || applying !== undefined}
          onClick={applyAll}
        >
          {t("artwork.use_all")}
        </DialogButton>
      </Focusable>
      <div style={{ margin: "8px 0", fontSize: "0.85em", opacity: 0.7 }}>
        {t(failed ? "artwork.failed" : "artwork.hint")}
      </div>
      {match !== undefined && (
        <>
          <Tabs tabs={tabs} active={kind} onChange={(id) => setKind(id as Kind)} />
          {images === undefined && <Loading />}
          {images === null && <Field focusable description={t("artwork.unreadable")} />}
          {images && shown.length === 0 && <Field focusable description={t("artwork.no_images")} />}
          <div ref={grid}>
            {rows.map((row, i) => (
              <Focusable
                key={`${kind}-${i}`}
                flow-children="horizontal"
                style={{
                  display: "grid",
                  gridTemplateColumns: `repeat(${columns}, 1fr)`,
                  gap: "8px",
                  marginBottom: "8px",
                }}
              >
                {row.map((image) => (
                  <DialogButton
                    key={image.url}
                    // The button's own focus colour shows around the image, as its frame.
                    style={{
                      position: "relative",
                      minWidth: 0,
                      height: "auto",
                      padding: "4px",
                      opacity: applying === image.url || applying === "all" ? 0.5 : 1,
                    }}
                    onClick={() => apply(image)}
                    onOKActionDescription={t("artwork.use")}
                  >
                    <img
                      src={image.thumb ?? image.url}
                      loading="lazy"
                      alt=""
                      style={{
                        display: "block",
                        width: "100%",
                        aspectRatio: ratio,
                        objectFit: kind === "logo" ? "contain" : "cover",
                        borderRadius: "2px",
                        background: "rgba(0, 0, 0, 0.35)",
                      }}
                    />
                    {applied[kind] === image.url && (
                      <span
                        style={{
                          position: "absolute",
                          top: "10px",
                          right: "10px",
                          display: "flex",
                          fontSize: "1.4em",
                          borderRadius: "50%",
                          background: "#0e141b",
                        }}
                      >
                        <ToneIcon tone="ok" />
                      </span>
                    )}
                  </DialogButton>
                ))}
              </Focusable>
            ))}
          </div>
        </>
      )}
    </Focusable>
  );
}
