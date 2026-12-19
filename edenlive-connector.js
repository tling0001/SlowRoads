// Optional EdenLive video-to-video adapter. The game supplies the selected biome prompt.
// Loaded as an ES module so the game itself stays framework-free.
(async () => {
  const status = (message) => {
    const node = document.getElementById("edenLiveStatus");
    if (node) node.textContent = message;
  };

  try {
    const [{ createFalClient }, { wma }] = await Promise.all([
      import("https://esm.sh/@fal-ai/client@alpha?bundle"),
      import("https://esm.sh/@fal-ai/client@alpha/realtime?bundle")
    ]);

    const fal = createFalClient({ proxyUrl: "/api/fal/proxy" });

    window.SLOWROADS_EDENLIVE_CONNECT = async ({ sourceStream, prompt, onStream }) => {
      if (!sourceStream || !sourceStream.getVideoTracks().length) {
        throw new Error("The game canvas video stream is unavailable.");
      }

      let remoteStream = null;
      let mediaReceived = false;
      let fatalError = null;

      const session = fal.realtime.open(wma("vast/eden-live-5b-video"), {
        localStream: sourceStream,
        receive: ["video"],
        onMedia: (stream) => {
          remoteStream = stream;
          mediaReceived = true;
          onStream(stream);
        },
        onState: (state) => {
          if (state === "failed") {
            status("Generative rendering failed · restoring procedural graphics…");
            window.SlowRoadsEdenLive?.disable();
          } else if (state === "live" && !mediaReceived) {
            status("Connected · waiting for generated frames…");
          }
        },
        onError: (error) => {
          fatalError = error || new Error("EdenLive realtime session failed");
          console.error("[EdenLive realtime]", fatalError);
          status("Generative rendering error · restoring procedural graphics…");
          window.SlowRoadsEdenLive?.disable();
        }
      });

      try {
        if (session.ready) await session.ready;
        session.send({
          type: "configure",
          prompt: String(prompt || "Photorealistic driving environment; preserve the input camera motion, road layout, vehicles and obstacles."),
          enable_prompt_expansion: true
        });
      } catch (error) {
        try { await session.close(); } catch {}
        throw error;
      }

      return {
        get stream() { return remoteStream; },
        get error() { return fatalError; },
        close: async () => {
          try { await session.close(); } finally {
            if (remoteStream) remoteStream.getTracks().forEach(track => track.stop());
          }
        }
      };
    };

    const health = await fetch("/api/fal/status", { cache: "no-store" }).then(response => response.ok ? response.json() : null).catch(() => null);
    status(health?.configured
      ? "Generative renderer ready · fal.ai 5B video service"
      : "Optional renderer unavailable · procedural Three.js graphics remain active");
    window.dispatchEvent(new CustomEvent("slowroads:edenlive-ready"));
  } catch (error) {
    console.error("[EdenLive connector load]", error);
    status("Optional renderer unavailable · procedural graphics active");
  }
})();
