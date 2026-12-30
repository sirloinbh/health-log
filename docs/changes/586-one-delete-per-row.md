# 586. One Delete button per visit and medicine row

- The swipe rows of the clinic visits and the medicines set `hasOwnDelete` of the shared kit 1.13.0 (sirloinbh/design-system#463). The Delete behind a closed row is out of the tab order and is not read, because the row shows its own (#548). A swipe still opens the row, and its button works as before.
