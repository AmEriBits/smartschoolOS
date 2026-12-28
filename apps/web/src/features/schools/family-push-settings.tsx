"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

function applicationKey(value: string): Uint8Array<ArrayBuffer> {
  const base64 = (value + "=".repeat((4 - value.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
}

export async function removeFamilyPushSubscription(token: string) {
  if (!("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration("/smartschools-push-worker.js");
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  try {
    await apiRequest("/parent/push/unsubscribe", { method: "POST", headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ endpoint: subscription.endpoint }) });
  } finally {
    await subscription.unsubscribe();
    localStorage.removeItem("smartschools-family-push-owner");
  }
}

export function FamilyPushSettings({ token, userId }: { token: string; userId: string }) {
  const [key, setKey] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void apiRequest<{ publicKey: string | null }>("/parent/push/config", { headers: { Authorization: `Bearer ${token}` } })
      .then(async config => {
        if (!active) return;
        setKey(config.publicKey); setReady(true);
        if ("serviceWorker" in navigator) {
          const registration = await navigator.serviceWorker.getRegistration("/smartschools-push-worker.js");
          const subscription = await registration?.pushManager.getSubscription();
          if (active) setSubscribed(Boolean(subscription) && localStorage.getItem("smartschools-family-push-owner") === userId);
        }
      }).catch(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [token, userId]);
  async function toggle() {
    setBusy(true); setMessage("");
    try {
      if (subscribed) {
        await removeFamilyPushSubscription(token); setSubscribed(false); setMessage("Browser notifications turned off."); return;
      }
      if (!key || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
        throw new Error("Browser notifications are not available on this device.");
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Notification permission was not granted.");
      const registration = await navigator.serviceWorker.register("/smartschools-push-worker.js");
      const subscription = await registration.pushManager.getSubscription() ??
        await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: applicationKey(key) });
      const json = subscription.toJSON();
      await apiRequest("/parent/push/subscribe", { method: "POST", headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ endpoint: subscription.endpoint, keys: json.keys }) });
      localStorage.setItem("smartschools-family-push-owner", userId);
      setSubscribed(true); setMessage("Browser notifications enabled.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not update browser notifications."); }
    finally { setBusy(false); }
  }
  return <section className="attendance-panel">
    <h2>Browser notifications</h2><p>Receive a general alert when your school posts a family update.</p>
    {ready && !key ? <p>Browser notifications are not configured for this deployment.</p> : null}
    {key ? <button type="button" disabled={busy} onClick={() => void toggle()}>{subscribed ? "Turn off notifications" : "Enable notifications"}</button> : null}
    {message ? <p role="status">{message}</p> : null}
  </section>;
}
