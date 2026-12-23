import { ask } from "./messages";

const status = document.querySelector("p")!;

async function send() {
  status.textContent = chrome.i18n.getMessage("sending");
  const error = await ask<"send">({ type: "send" });
  if (error) status.textContent = chrome.i18n.getMessage(error);
  else window.close();
}

document.documentElement.lang = chrome.i18n.getUILanguage();
void send();
