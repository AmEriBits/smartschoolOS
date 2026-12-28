self.addEventListener("push", event => {
  let message = { title: "SmartSchools", body: "Your school has posted a family update." };
  try { if (event.data) message = { ...message, ...event.data.json() }; } catch {}
  event.waitUntil(self.registration.showNotification(message.title, { body: message.body, tag: "smartschools-family" }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/schools"));
});
