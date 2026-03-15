import { createCliRenderer } from "@opentui/core"
import { openDatabase } from "./infrastructure/database/schema.ts"
import { seedCountriesIfEmpty } from "./application/seeder.ts"
import { createCollector } from "./application/collector.ts"
import { createWeatherService } from "./application/weather-service.ts"
import { createApp } from "./ui/app.ts"

const DB_PATH = "weather.db"

const main = async () => {
  // 1. Open database and apply schema
  const db = openDatabase(DB_PATH)

  // 2. Seed countries if first run
  process.stdout.write("Checking country data...\r")
  const countryCount = await seedCountriesIfEmpty(db)
  process.stdout.write(`                         \r`)

  // 3. Create services
  const service = createWeatherService(db)

  // 4. Create renderer
  const renderer = await createCliRenderer({
    exitOnCtrlC: true,
    useMouse: true,
    autoFocus: true,
    useAlternateScreen: true,
  })

  // 5. Build UI
  const app = createApp(renderer, service, countryCount)

  // 6. Start collector (runs first sync immediately, then hourly)
  const collector = createCollector(db, (state) => {
    app.onCollectorUpdate(state)
  })
  const stopCollector = collector.start()

  // 7. Clean up on exit
  renderer.on("destroy", () => {
    stopCollector()
    db.close()
  })
}

main().catch((err) => {
  console.error("Fatal error:", err)
  process.exit(1)
})
