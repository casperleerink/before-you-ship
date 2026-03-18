self.addEventListener("push", (event) => {
	if (!event.data) {
		return;
	}

	const data = event.data.json();
	event.waitUntil(
		self.registration.showNotification(data.title, {
			body: data.body,
			icon: "/favicon.ico",
			data: { url: data.url },
		})
	);
});

self.addEventListener("notificationclick", (event) => {
	event.notification.close();

	const url = event.notification.data?.url;
	if (!url) {
		return;
	}

	event.waitUntil(
		self.clients
			.matchAll({ type: "window", includeUncontrolled: true })
			.then((clients) => {
				for (const client of clients) {
					if (client.url.includes(self.location.origin) && "focus" in client) {
						client.navigate(url);
						return client.focus();
					}
				}
				return self.clients.openWindow(url);
			})
	);
});
