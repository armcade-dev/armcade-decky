import { addEventListener, removeEventListener } from "@decky/api";
import {
  DialogButton,
  DialogControlsSection,
  DialogControlsSectionHeader,
  DropdownItem,
  Field,
  ModalRoot,
  showModal,
  TextField,
} from "@decky/ui";
import qrcode from "qrcode-generator";
import { useEffect, useRef, useState } from "react";
import * as cli from "./cli";
import type { CliError, Root } from "./cli";
import { queueArtwork } from "./artwork";
import { errorText, nameOf, t } from "./i18n";
import { rootLabel } from "./Import";
import { forgetLibrary } from "./library";
import { showAsNew } from "./newGames";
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

// Asks for the code a browser shows, the keyboard already open: typed, it lets that browser in.
// showModal gives closeModal; onClosed tells the screen it may ask again.
function PairModal({ closeModal, onClosed }: { closeModal?: () => void; onClosed: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<CliError | undefined>();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector("input")?.click(); // a click on a field is what opens Steam's on-screen keyboard
  }, []);
  const close = () => {
    onClosed();
    closeModal?.();
  };
  const approve = async (value: string) => {
    const result = await cli.receiveApprove(value);
    if (result.ok) return close();
    setError(result.error);
    setCode("");
  };
  return (
    <ModalRoot closeModal={close}>
      <div ref={box}>
        <TextField
          label={t("receive.waiting")}
          value={code}
          mustBeNumeric
          focusOnMount
          onChange={(e) => {
            const value = e.currentTarget.value.replace(/\D/g, "").slice(0, 4);
            setCode(value);
            if (value.length === 4) approve(value); // four digits: no button to reach with the pad
          }}
        />
      </div>
      {error && <Field focusable description={errorText(error)} />}
    </ModalRoot>
  );
}

// Receive games: a server on the local network, alive while this section is shown, that a phone or a PC sends games
// to from a page; each game received is moved into the root's ROMs folder by the backend, and its shortcut added here.
export function ReceiveSection() {
  const [roots, setRoots] = useState<Root[]>([]);
  const [root, setRoot] = useState<string | undefined>();
  const [url, setUrl] = useState<string | undefined>();
  const [token, setToken] = useState("");
  const asking = useRef(false);
  const askCode = () => {
    if (asking.current) return; // one at a time: a second browser waits until this one is answered
    asking.current = true;
    showModal(<PairModal onClosed={() => (asking.current = false)} />);
  };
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
      showAsNew(appid);
      queueArtwork([{ appid, title: game.title, system: game.system }]);
      forgetLibrary();
      setAdded((list) => [...list, game]);
    });
    // A phone used the QR code: a new token, so the old code lets nobody else in.
    const tokenListener = addEventListener<[string]>("receive_token", setToken);
    const waitingListener = addEventListener<[]>("receive_waiting", askCode);
    return () => {
      removeEventListener("receive_added", listener);
      removeEventListener("receive_token", tokenListener);
      removeEventListener("receive_waiting", waitingListener);
    };
  }, [url]);

  const start = async () => {
    if (!root) return;
    setError(undefined);
    const result = await cli.receiveStart(root);
    if (!shown.current) return cli.receiveStop(); // left while it started: no server without its screen
    if (!result.ok) return setError(result.error);
    setAdded([]);
    setToken(result.data.token);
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
            menuLabel={t("import.destination")}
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
          <div style={{ display: "flex", justifyContent: "center", padding: "8px" }}>
            {/* The QR code carries a one-time token in the fragment: a phone is let in without a code. */}
            <img src={qrImage(`${url}#t=${token}`)} alt={url} />
          </div>
          <DialogButton onClick={askCode}>{t("receive.code")}</DialogButton>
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
