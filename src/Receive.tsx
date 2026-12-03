import { addEventListener, removeEventListener } from "@decky/api";
import { DialogButton, DialogControlsSection, DialogControlsSectionHeader, DropdownItem, Field } from "@decky/ui";
import qrcode from "qrcode-generator";
import { useEffect, useRef, useState } from "react";
import * as cli from "./cli";
import type { CliError, Root } from "./cli";
import { queueArtwork } from "./artwork";
import { errorText, nameOf, t } from "./i18n";
import { rootLabel } from "./Import";
import { forgetLibrary } from "./library";
import { addShortcut } from "./steam";

interface Received {
  path: string;
  title: string;
  system: string;
}

// The QR of url as an image a phone's camera reads.
function qrImage(url: string): string {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  return qr.createDataURL(6, 2);
}

// Receive games: a server on the local network, alive while this section is shown, that a phone or a PC sends games
// to from a page; each game received is moved into the root's ROMs folder by the backend, and its shortcut added here.
export function ReceiveSection() {
  const [roots, setRoots] = useState<Root[]>([]);
  const [root, setRoot] = useState<string | undefined>();
  const [url, setUrl] = useState<string | undefined>();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<CliError | undefined>();
  const [added, setAdded] = useState<Received[]>([]);
  const shown = useRef(true);

  useEffect(() => {
    cli.roots().then((found) => {
      setRoots(found);
      setRoot((r) => r ?? found[0]?.path);
    });
    return () => {
      shown.current = false;
      cli.receiveStop(); // leaving the page ends receiving: the server lives as long as the screen
    };
  }, []);

  useEffect(() => {
    if (!url) return;
    const listener = addEventListener<[Received]>("receive_added", async (game) => {
      const appid = await addShortcut(await cli.cliPath(), game.title, game.path);
      queueArtwork([{ appid, title: game.title }]);
      forgetLibrary();
      setAdded((list) => [...list, game]);
    });
    // Too many wrong PINs: the server changed it.
    const pinListener = addEventListener<[string]>("receive_pin", setPin);
    return () => {
      removeEventListener("receive_added", listener);
      removeEventListener("receive_pin", pinListener);
    };
  }, [url]);

  const start = async () => {
    if (!root) return;
    setError(undefined);
    const result = await cli.receiveStart(root);
    if (!shown.current) return cli.receiveStop(); // left while it started: no server without its screen
    if (!result.ok) return setError(result.error);
    setAdded([]);
    setPin(result.data.pin);
    setUrl(result.data.url);
  };
  const stop = async () => {
    await cli.receiveStop();
    setUrl(undefined);
  };

  return (
    <DialogControlsSection>
      <DialogControlsSectionHeader>{t("receive.title")}</DialogControlsSectionHeader>
      {!url && (
        <>
          <DropdownItem
            label={t("import.destination")}
            rgOptions={roots.map((r) => ({ data: r.path, label: rootLabel(r) }))}
            selectedOption={root}
            onChange={(option) => setRoot(option.data)}
          />
          <DialogButton disabled={!root} onClick={start}>
            {t("receive.start")}
          </DialogButton>
        </>
      )}
      {error && <Field focusable description={errorText(error)} />}
      {url && (
        <>
          <Field focusable label={t("receive.open")} description={url} />
          <Field focusable label={t("receive.pin")}>
            <span style={{ fontSize: "2em", letterSpacing: "0.2em", fontFamily: "monospace" }}>{pin}</span>
          </Field>
          <div style={{ display: "flex", justifyContent: "center", padding: "8px" }}>
            {/* The QR code carries the PIN in the fragment: a phone signs in without typing it. */}
            <img src={qrImage(`${url}#pin=${pin}`)} alt={url} />
          </div>
          <Field focusable description={t("receive.warning")} />
          {added.map((game) => (
            <Field key={game.path} focusable label={game.title} description={nameOf("system", game.system)} />
          ))}
          <DialogButton onClick={stop}>{t("receive.stop")}</DialogButton>
        </>
      )}
    </DialogControlsSection>
  );
}
