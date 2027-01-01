#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Rect {
    pub fn center(&self) -> (f64, f64) {
        (self.x + self.w / 2.0, self.y + self.h / 2.0)
    }

    fn contains(&self, (px, py): (f64, f64)) -> bool {
        px >= self.x && px < self.x + self.w && py >= self.y && py < self.y + self.h
    }
}

const GAP: f64 = 4.0;
const MARGIN: f64 = 8.0;

/// Screen holding the rect's center, else the closest one (unplugged display).
pub fn screen_for(rect: Rect, screens: &[Rect]) -> Option<Rect> {
    let c = rect.center();
    screens.iter().copied().find(|s| s.contains(c)).or_else(|| {
        screens.iter().copied().min_by(|a, b| {
            let d = |s: &Rect| {
                let (sx, sy) = s.center();
                (sx - c.0).powi(2) + (sy - c.1).powi(2)
            };
            d(a).total_cmp(&d(b))
        })
    })
}

pub fn clamp_into(rect: Rect, screen: Rect) -> Rect {
    let w = rect.w.min(screen.w);
    let h = rect.h.min(screen.h);
    Rect {
        x: rect.x.clamp(screen.x, screen.x + screen.w - w),
        y: rect.y.clamp(screen.y, screen.y + screen.h - h),
        w,
        h,
    }
}

/// Opens the editor beside the bubble, toward the larger part of the screen.
pub fn place_editor(bubble: Rect, (w, h): (f64, f64), screen: Rect) -> Rect {
    let (cx, cy) = bubble.center();
    let (sx, sy) = screen.center();
    let x = if cx > sx {
        bubble.x - w - GAP
    } else {
        bubble.x + bubble.w + GAP
    };
    let y = if cy > sy {
        bubble.y + bubble.h - h
    } else {
        bubble.y
    };
    let inner = Rect {
        x: screen.x + MARGIN,
        y: screen.y + MARGIN,
        w: screen.w - 2.0 * MARGIN,
        h: screen.h - 2.0 * MARGIN,
    };
    clamp_into(Rect { x, y, w, h }, inner)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Rect = Rect {
        x: 0.0,
        y: 25.0,
        w: 1440.0,
        h: 875.0,
    };
    const SIZE: (f64, f64) = (520.0, 620.0);

    fn bubble(x: f64, y: f64) -> Rect {
        Rect {
            x,
            y,
            w: 72.0,
            h: 72.0,
        }
    }

    #[test]
    fn editor_never_covers_the_bubble_nor_leaves_the_screen() {
        for (x, y) in [
            (0.0, 25.0),
            (1368.0, 25.0),
            (0.0, 828.0),
            (1368.0, 828.0),
            (700.0, 400.0),
        ] {
            let b = bubble(x, y);
            let e = place_editor(b, SIZE, SCREEN);
            assert!(
                e.x + e.w <= b.x || e.x >= b.x + b.w,
                "covers bubble at {x},{y}"
            );
            assert_eq!(clamp_into(e, SCREEN), e);
        }
    }

    #[test]
    fn oversized_editor_shrinks_to_the_screen() {
        let e = place_editor(bubble(1300.0, 100.0), (3000.0, 3000.0), SCREEN);
        assert_eq!((e.w, e.h), (1424.0, 859.0));
    }

    #[test]
    fn bubble_returns_from_an_unplugged_display() {
        let b = bubble(-1800.0, 300.0);
        let s = screen_for(b, &[SCREEN]).unwrap();
        assert_eq!(clamp_into(b, s).x, 0.0);
    }
}
