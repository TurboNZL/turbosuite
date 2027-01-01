//! The TurboSuite website: its pages described with `turbo-screens` and drawn by the engine's painter. What it says comes from `content.json`
//! (written by scripts/make-pages.mjs, which writes the plain pages from the same data); fetching, addresses and remembering are the page's (assets/app.js).

use serde::Deserialize;
use std::{cell::RefCell, collections::{HashMap, HashSet}};
use turbo_egui::{Page, kit::{Glass, Palette}};
use turbo_egui_paint::{Kitchen, Painter, Sent};
use turbo_screens::*;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
extern "C" {
    /// Fetch and decode a picture, then call `give`.
    #[wasm_bindgen(js_namespace = site)]
    fn want(url: &str);
    #[wasm_bindgen(js_namespace = site)]
    fn route(hash: &str);
    #[wasm_bindgen(js_namespace = site)]
    fn save(key: &str, value: &str);
    #[wasm_bindgen(js_namespace = site)]
    fn leave(url: &str);
    /// The first picture has been drawn: the plain page can go.
    #[wasm_bindgen(js_namespace = site)]
    fn shown(ground: &str);
}

#[derive(Clone, Deserialize)]
pub struct Content { pub apps: Vec<App>, pub notice: String, pub about: Vec<Note> }
#[derive(Clone, Deserialize)]
pub struct Note { pub title: String, pub text: String }
#[derive(Clone, Deserialize)]
pub struct App { pub id: String, pub name: String, pub blurb: String, pub tag: String, pub body: String, pub facts: Vec<(String, String)>, pub runs: Vec<String>, pub status: String, pub licence: String, pub links: Vec<Go>, #[serde(default)] pub shots: Vec<ShotOf>, pub icon: Option<String> }
#[derive(Clone, Deserialize)]
pub struct Go { pub label: String, pub url: String, #[serde(default)] pub primary: bool }
#[derive(Clone, Deserialize)]
pub struct ShotOf { pub url: String, pub caption: String }

#[derive(Default)]
struct Outside {
    pictures: HashMap<String, (egui::ColorImage, bool)>,
    asked: HashSet<String>,
    shots: HashMap<String, Vec<ShotOf>>,
    /// pictures that turned out higher than wide: a phone's screen, shown narrow and whole
    tall: std::collections::HashSet<String>,
    hash: Option<String>,
    ctx: Option<egui::Context>,
}
thread_local! { static OUT: RefCell<Outside> = Default::default(); }

fn wake() { if let Some(c) = OUT.with_borrow(|o| o.ctx.clone()) { c.request_repaint(); } }

/// A picture that was asked for, decoded: RGBA bytes.
#[wasm_bindgen]
pub fn give(url: &str, width: usize, height: usize, rgba: &[u8]) {
    if width * height * 4 != rgba.len() { return; }
    let picture = egui::ColorImage::from_rgba_unmultiplied([width, height], rgba);
    OUT.with_borrow_mut(|o| { if height > width { o.tall.insert(url.into()); } o.pictures.insert(url.into(), (picture, false)); });
    wake();
}

/// An app's own list of screenshots, fetched from its repository: `[{"url", "caption"}]`.
#[wasm_bindgen]
pub fn shots(app: &str, json: &str) {
    let Ok(list) = serde_json::from_str::<Vec<ShotOf>>(json) else { return };
    if list.is_empty() { return; }
    OUT.with_borrow_mut(|o| o.shots.insert(app.into(), list));
    wake();
}

/// The address changed (back, forward, a link).
#[wasm_bindgen]
pub fn go(hash: &str) {
    OUT.with_borrow_mut(|o| o.hash = Some(hash.into()));
    wake();
}

#[wasm_bindgen]
pub fn start(content: &str, hash: &str, look: &str, palette: &str) -> Result<(), JsValue> {
    let content: Content = serde_json::from_str(content).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let (hash, look, palette) = (hash.to_owned(), look.to_owned(), palette.to_owned());
    turbo_egui::window::run("TurboSuite", move |ctx| {
        OUT.with_borrow_mut(|o| o.ctx = Some(ctx.clone()));
        Site::new(ctx, content, &hash, &look, &palette)
    });
    Ok(())
}

fn photo() -> Box<dyn FnMut(&egui::Context, &str) -> Option<egui::load::SizedTexture>> {
    let mut held: HashMap<String, egui::TextureHandle> = HashMap::new();
    Box::new(move |ctx, url| {
        if url.is_empty() { return None; }
        // a picture may arrive twice: the app's logo first, then the screenshot, which takes its place
        let (ready, ask) = OUT.with_borrow_mut(|o| {
            let ready = o.pictures.remove(url).map(|(p, _)| p);
            let ask = ready.is_none() && !held.contains_key(url) && o.asked.insert(url.into());
            (ready, ask)
        });
        if ask { want(url); } // outside the borrow: the page may answer at once
        if let Some(p) = ready { held.insert(url.into(), ctx.load_texture(url, p, egui::TextureOptions::LINEAR)); }
        held.get(url).map(egui::load::SizedTexture::from_handle)
    })
}

/// Lucide drawings (ISC) the kit does not carry.
fn icon(name: &str) -> Option<&'static str> {
    Some(match name {
        "layoutGrid" => "M4 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z|M15 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z|M15 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z|M4 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z",
        "download" => "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4|m7 10 5 5 5-5|M12 15V3",
        "code" => "m16 18 6-6-6-6|m8 6-6 6 6 6",
        "fileText" => "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z|M14 2v4a2 2 0 0 0 2 2h4|M16 13H8|M16 17H8",
        _ => return None,
    })
}

/// Over the whole width, where cards would stand side by side.
fn wide(s: Section) -> Section { Section { wide: true, ..s } }

struct Site { painter: Painter, content: Content, tab: String, app: Option<String>, look: String, palette: String, drawn: bool }

impl Site {
    fn new(ctx: &egui::Context, content: Content, hash: &str, look: &str, palette: &str) -> Site {
        let look = if turbo_egui::look::all().iter().any(|l| l.0 == look) { look } else { "liquid" };
        let palette = if Palette::all().iter().any(|p| p.0 == palette) { palette } else { "red" };
        let mut painter = Painter::new(ctx, palette, Kitchen { photo: photo(), icon, ..Kitchen::new(Words::of("TurboSuite")) });
        painter.wear_look(ctx, look, palette);
        painter.tabs_on_top = true; // a website has its menu at the top; a narrow window keeps it at the bottom
        let mut site = Site { painter, content, tab: "apps".into(), app: None, look: look.into(), palette: palette.into(), drawn: false };
        site.read(hash);
        site
    }

    /// `#about`, `#look`, `#app/<id>`; anything else is the list of apps.
    fn read(&mut self, hash: &str) {
        let h = hash.trim_start_matches('#');
        self.app = h.strip_prefix("app/").filter(|id| self.content.apps.iter().any(|a| a.id == *id)).map(Into::into);
        self.tab = match h { "about" => "about", "look" => "settings", _ => "apps" }.into();
    }

    fn address(&self) -> String {
        match (&self.app, self.tab.as_str()) { (Some(id), _) => format!("app/{id}"), (None, "about") => "about".into(), (None, "settings") => "look".into(), _ => "apps".into() }
    }

    fn icon_of(a: &App) -> Picture {
        Picture { url: a.icon.clone().unwrap_or_default(), name: a.name.clone(), shape: Cut::Square, ..Picture::default() }
    }

    /// The app's first screenshot, or its icon on a plate until there is one (assets/app.js draws both). A right click or a long press opens its links.
    fn card_of(a: &App) -> Part {
        let mut picture = Site::icon_of(a);
        let main = OUT.with_borrow(|o| o.shots.get(&a.id).and_then(|s| s.first()).cloned()).or_else(|| a.shots.first().cloned());
        match main {
            Some(s) => picture = Picture { url: format!("{}#main", s.url), name: s.caption, shape: Cut::Wide, ..Picture::default() },
            None if !picture.url.is_empty() => { picture.url.push_str("#card"); picture.shape = Cut::Wide; }
            None => {}
        }
        let item = |label: &str, act: Act| MenuItem { label: label.into(), act, icon: None, on: false, bad: false, group: false, switch: None, amount: None, under: Vec::new() };
        let mut menu = vec![item("Open", act("open").of(a.id.clone()))];
        menu.extend(a.links.iter().map(|g| item(&g.label, act("leave").of(g.url.clone()))));
        Tile { id: a.id.clone(), picture, title: a.name.clone(), note: a.blurb.clone(), act: Some(act("open").of(a.id.clone())), menu, ..Tile::default() }.into()
    }

    fn home(&self) -> Screen {
        let mut sections = vec![wide(section("hello", "", Set::Bare, vec![
            text(Tone::Big, "Small apps for ordinary jobs, built to feel like one."),
            text(Tone::Strong, &*self.content.notice),
            Part::Buttons { buttons: vec![button("Read the note", act("tab").of("about")).strong().icon(Icon::Info), button("Change the look", act("tab").of("settings")).icon(Icon::Settings)] },
        ]))];
        sections.push(wide(section("apps", "", Set::Grid, self.content.apps.iter().map(Site::card_of).collect())));
        sections.push(wide(section("foot", "", Set::Bare, vec![
            quiet("TurboSuite is vibecoded: an AI writes the code, for personal use first."),
            Part::Buttons { buttons: vec![button("About", act("tab").of("about")), button("Source on GitHub", act("leave").of("https://github.com/TurboNZL")).icon(Icon::Code)] },
        ])));
        Screen { title: "TurboSuite".into(), sections, ..Screen::default() }
    }

    fn page(&self, a: &App) -> Screen {
        let go = |g: &Go| { let b = button(g.label.clone(), act("leave").of(g.url.clone())); if g.primary { b.strong().icon(Icon::Download) } else { b.icon(Icon::Code) } };
        let mut sections = vec![
            section("top", "", Set::Bare, vec![Header { picture: Site::icon_of(a), title: a.name.clone(), by: a.tag.clone(), facts: a.runs.join(" · "), buttons: a.links.iter().map(go).collect(), ..Header::default() }.into()]),
            wide(card("what", "", vec![text(Tone::Plain, &*a.body)])),
        ];
        let shots = OUT.with_borrow(|o| o.shots.get(&a.id).cloned()).unwrap_or_else(|| a.shots.clone());
        // phone screens stand side by side; wider ones get a card each, two to a row where there is room
        let (tall, flat): (Vec<&ShotOf>, Vec<&ShotOf>) = shots.iter().partition(|x| OUT.with_borrow(|o| o.tall.contains(&x.url)));
        for (i, x) in flat.iter().enumerate() {
            sections.push(card(format!("shot{i}"), "", vec![Part::Picture(Picture { url: x.url.clone(), name: x.caption.clone(), ..Picture::default() }), quiet(&*x.caption)]));
        }
        if !tall.is_empty() {
            // a tile has two lines for a name and two under it, so a long caption is split at its first pause
            let tiles = tall.iter().map(|x| {
                let (title, note) = [". ", ": ", ", ", "; "].iter().filter_map(|p| x.caption.find(p)).min().map_or((x.caption.as_str(), ""), |i| (&x.caption[..i], x.caption[i + 2..].trim()));
                Tile { id: x.url.clone(), title: title.trim_end_matches('.').into(), note: note.into(), picture: Picture { url: x.url.clone(), name: x.caption.clone(), shape: Cut::Tall, ..Picture::default() }, act: Some(act("leave").of(x.url.clone())), ..Tile::default() }.into()
            }).collect();
            sections.push(wide(section("phones", "On a phone", Set::Grid, tiles)));
        }
        sections.push(section("facts", "What it does", Set::Lines, a.facts.iter().map(|(t, d)| Line { id: t.clone(), title: t.clone(), note: d.clone(), long: true, ..Line::default() }.into()).collect()));
        sections.push(card("state", "Where it stands", vec![text(Tone::Plain, &*a.status), quiet(format!("Licence: {}", a.licence))]));
        Screen { title: a.name.clone(), back: Some(act("back")), sections, ..Screen::default() }
    }

    fn about(&self) -> Screen {
        let sections = self.content.about.iter().enumerate().map(|(i, n)| card(format!("n{i}"), n.title.clone(), vec![text(Tone::Plain, &*n.text)])).chain([card("out", "Elsewhere", vec![Part::Buttons { buttons: vec![
            button("Source on GitHub", act("leave").of("https://github.com/TurboNZL")).icon(Icon::Code),
        ] }])]).collect();
        Screen { title: "About".into(), sections, ..Screen::default() }
    }

    fn looks(&self) -> Screen {
        let dark = self.painter.k.p.dark;
        let hex = |c: egui::Color32| format!("#{:02x}{:02x}{:02x}", c.r(), c.g(), c.b());
        let swatches = Palette::all().iter().filter(|p| p.1.dark == dark).map(|(id, p)| Swatch { id: id.clone(), label: id.trim_end_matches("-light").replace('-', " "), colour: hex(p.accent), inner: hex(p.bg) }).collect();
        Screen { title: "Look".into(), sections: vec![
            card("style", "Style", vec![quiet("The same pages, drawn the ways the apps can draw them."), choices(turbo_egui::look::all().iter().map(|(i, l)| Choice { id: i.clone(), label: l.clone(), group: String::new() }).collect(), &self.look, act("look"))]),
            card("colour", "Colour", vec![choices(options([("dark", "Dark"), ("light", "Light")]), if dark { "dark" } else { "light" }, act("mode")), Part::Swatches { options: swatches, on: self.palette.clone(), act: act("palette") }]),
        ], ..Screen::default() }
    }

    fn window(&self) -> Window {
        let app = self.app.as_ref().and_then(|id| self.content.apps.iter().find(|a| &a.id == id));
        let screen = match app {
            Some(a) => self.page(a),
            None => match self.tab.as_str() { "about" => self.about(), "settings" => self.looks(), _ => self.home() },
        };
        let tab = |id: &str, label: &str, icon| Tab { id: id.into(), label: label.into(), icon, count: String::new() };
        let mut words = Words::of("TurboSuite");
        words.settings = "Look".into();
        Window { key: self.address(), depth: usize::from(app.is_some()), tab: self.tab.clone(), tabs: Tabs::new(vec![tab("apps", "Apps", Icon::LayoutGrid), tab("about", "About", Icon::Info)], Icon::Settings, &words), screen, running: Vec::new(), again: None }
    }

    fn wear(&mut self, ctx: &egui::Context) {
        self.painter.wear(ctx, &self.palette);
        save("palette", &self.palette);
    }

    fn hear(&mut self, ctx: &egui::Context, s: Sent) {
        let word = s.value.as_str().unwrap_or("").to_owned();
        let of = s.of.as_str().unwrap_or("").to_owned();
        match s.act.as_str() {
            "tab" => { (self.tab, self.app) = (if of.is_empty() { word } else { of }, None); }
            "open" => self.app = Some(of),
            "back" => self.app = None,
            "leave" => leave(&of),
            "look" => { self.look = word; self.painter.wear_look(ctx, &self.look, &self.palette); save("look", &self.look); }
            "mode" => { let base = self.palette.trim_end_matches("-light"); self.palette = if word == "light" { format!("{base}-light") } else { base.to_owned() }; self.wear(ctx); }
            "palette" => { self.palette = word; self.wear(ctx); }
            _ => {}
        }
    }
}

impl Page for Site {
    fn palette(&self) -> &Palette { &self.painter.k.p }
    fn draw(&mut self, ui: &mut egui::Ui) -> Glass {
        if let Some(h) = OUT.with_borrow_mut(|o| o.hash.take()) { self.read(&h); }
        let window = self.window();
        let (glass, sent) = self.painter.draw(ui, &window);
        if !self.drawn { self.drawn = true; let c = self.painter.k.p.bg; shown(&format!("#{:02x}{:02x}{:02x}", c.r(), c.g(), c.b())); }
        if !sent.is_empty() {
            let before = self.address();
            for s in sent { self.hear(ui.ctx(), s); }
            let now = self.address();
            if now != before { route(if now == "apps" { "" } else { &now }); }
            ui.ctx().request_repaint();
        }
        glass
    }
}
