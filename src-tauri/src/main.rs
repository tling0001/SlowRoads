// Windows: run as a windowed app, so no terminal window opens beside the game (kept in debug builds).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    slowroads_lib::run()
}
