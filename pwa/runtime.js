// Imported by the generated worker. The build plugin replaces this token.
const PORUCH_VERSION = '__PORUCH_BUILD_ID__'

// The generated Workbox worker owns all fetch handling and precaching. Keep this
// imported script limited to version reporting for the app's update coordinator.
self.addEventListener('message', event => {
  if (event.data?.type === 'PORUCH_GET_VERSION') event.ports[0]?.postMessage({ version: PORUCH_VERSION })
})
