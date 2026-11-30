import "./App.css"
import sticky from "./assets/sticky.png";
import connector from "./assets/connector.png";
import mouse from "./assets/mouse.png";
import html2canvas from "html2canvas";
import {jsPDF} from "jspdf";

import {useState, useEffect, useRef} from "react";

//six flowchart shapes shown in the popup menu
const shapeOptions = [
  {key: "decision", name: "Decision"},
  {key: "process", name: "Process"},
  {key: "terminator", name: "Start/End"},
  {key: "io", name: "Input/Output"},
  {key: "document", name: "Document"},
  {key: "database", name: "Database"}
];

//types of lines
const lineOptions = [
  {key: "line", name: "Straight line"},
  {key: "arrow", name: "Straight arrow"},
  {key: "curved", name: "Curved arrow"},
  {key: "elbow", name: "Elbow arrow"}
];

//const border and fill for all shapes
const shapeAttributes = {
  fill: "white",
  stroke: "#333333",
  strokeWidth: 1.5,
  strokeLinejoin: "round",
  vectorEffect: "non-scaling-stroke"
};

//width and height of each flowchart shape
const shapeDefaults = {
  decision: {w: 170, h: 110},
  process: {w: 160, h: 90},
  terminator: {w: 160, h: 70},
  io: {w: 170, h: 90},
  document: {w: 160, h: 100},
  database: {w: 120, h: 130}
};

//draw the shapes that fill the container box
function ShapeSvg({shape, className}) {
  return (
    <svg className = {className} viewBox = "0 0 100 100" preserveAspectRatio = "none">
      {/*decision diamond */}
      {shape === "decision" && (
        <polygon points = "50,0 100,50 50,100, 0,50" {...shapeAttributes} />
      )}

      {/*process rectangle */}
      {shape === "process" && (
        <rect x = "0" y = "0" width = "100" height = "100" {...shapeAttributes} />
      )}

      {/*terminator ellipse */}
      {shape === "terminator" && (
        <ellipse cx = "50" cy = "50" rx = "50" ry = "50" {...shapeAttributes} />
      )}

      {/*io parallelogram */}
      {shape === "io" && (
        <polygon points = "15,0 100,0 85,100, 0,100" {...shapeAttributes} />
      )}

      {/*document*/}
      {shape === "document" && (
        <path d = "M0,0 H100 v88 C85,78 70,78 50,88 C30,98 15,98 0,88 Z" {...shapeAttributes} />
      )}
      
      {/*database cylinder */}
      {shape === "database" && (
        <>
          <path d = "M0,12 V88 A50,12 0 0 0 100,88 V12 Z" {...shapeAttributes} />
          <ellipse cx = "50" cy = "12" rx = "50" ry = "12" {...shapeAttributes} />
        </>        
      )}
    </svg>
  );
}

//Draw the arrows according to type, from one endpoint to another
function linePath(type, a, b) {
  const midX = (a.x+b.x)/2;
  const midY = (a.y+b.y)/2;

  //line whose slope has lower absolute value slope is horizontal and otherwise is vertical
  const horizontal = Math.abs(a.x-b.x) >= Math.abs(a.y-b.y);

  //draw a smooth s for curved line
  if (type === "curved") {
    return horizontal 
    ? `M${a.x},${a.y} C${midX},${a.y} ${midX},${b.y} ${b.x},${b.y}` 
    : `M${a.x},${a.y} C${a.x},${midY} ${b.x},${midY} ${b.x},${b.y}`;
  }

  //draw a rectangular turn for the elbow line
  if (type === "elbow") {
    return horizontal 
    ? `M${a.x},${a.y} L${midX},${a.y} L${midX},${b.y} L${b.x},${b.y}` 
    : `M${a.x},${a.y} L${a.x},${midY} L${b.x},${midY} L${b.x},${b.y}`;
  }

  //draw a straight line
  return `M${a.x},${a.y} L${b.x},${b.y}`;
}

//how close cursor must be to a connection handle to snap to it
const SNAP_RADIUS = 24;
//how close we need to snap to horizontal/vertical
const SNAP_ANGLE = 8;
//how far away do we still count as hovering
const HOVER_MARGIN = 14;

//position and rendered size of box
function boxRect(box) {
  const el = document.getElementById(`box-${box.id}`);
  return {x: box.x, y: box.y, w: el ? el.offsetWidth : box.width, h: el ? el.offsetHeight : box.height};
}

//snapping handle for connector goes to middle of boxes' edges
function anchorsOf(box) {
  const r = boxRect(box);
  return [
    {x: r.x + r.w/2, y: r.y, boxID: box.id},
    {x: r.x + r.w, y: r.y+r.h/2, boxID: box.id},
    {x: r.x + r.w/2, y: r.y+r.h, boxID: box.id},
    {x: r.x, y: r.y+r.h/2, boxID: box.id}
  ];
}

//calculates closest connector handle
function closestAnchor(point, anchors) {
  let best = null;
  for (const anchor of anchors) {
    const dist = Math.hypot(anchor.x - point.x, anchor.y -point.y);
    if (!best || dist < best.dist) best = {...anchor, dist};
  }
  return best;
}

export default function App() {

  //keep track of which tool is active
  const [activeTool, setActiveTool] = useState(null);

  //keep track of which textbox is selected
  const [boxes, setBoxes] = useState([]);
  const [selectedID, setSelectedID] = useState(null);
  const selected = boxes.find((box) => box.id === selectedID);

  const canFormat = selected?.type === "text" || selected?.type === "shape";

  //whether the size popup is showing
  const [sizeMenuOpen, setSizeMenuOpen] = useState(false);

  //keep track of sticky menu visibility and current sticky color
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [stickyColor, setStickyColor] = useState(null);

  //keep track of flowchart shape menu visibility and current shape
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false);
  const [shapeType, setShapeType] = useState(null);

  //keep track of the lines placed, selected one, and the line menu
  const [lines, setLines] = useState([]);
  const [selectedLineID, setSelectedLineID] = useState(null);
  const [lineMenuOpen, setLineMenuOpen] = useState(false);
  const [lineType, setLineType] = useState(null);

  //keep track of line startpoint
  const [lineStart,setLineStart] = useState(null);

  //keep track of cursor position so a tiny square representing the sticky can fall under it
  const [cursurPos, setCursorPos] = useState(null);

  //keep track of cursor position based on top left of the canvas for line preview
  const [canvasPos, setCanvasPos] = useState(null);

  //keep track of the position of the connector handle while hovering
  const [hoverAnchor, setHoverAnchor] = useState(null);

  //keep track of the shape being dragged
  const [shapeDraft, setShapeDraft] = useState(null);
  const shapeDraftRef = useRef(null);

  //points at the canvas div so we can turn it into a pdf
  const canvasRef = useRef(null);

  //text can be small, medium, or large, this is the literal for representing each pixel size
  const sizeOptions = [
    {label: "S", px: 18},
    {label: "M", px: 24},
    {label: "L", px: 30}
  ];

  //stickies can be pink, yellow, blue, green, and purple
  const stickyColors = [
    {name: "pink", hex: "#F9A8C9"},
    {name: "yellow", hex: "#FFE680"},
    {name: "blue", hex: "#9CCBF5"},
    {name: "green", hex: "#A8E0A0"},
    {name: "purple", hex: "#C9AEF0"}
  ];

  //representing the textbox corners
  const CORNERS = ["nw", "ne", "sw", "se"];

  //minimum resizing size for textbox
  const minWidth = 60;
  const minHeight = 40;

  //minimum size for sticky note
  const stickyMin = 120;

  //minimum size for flochart shapes
  const shapeMinWidth = 80;
  const shapeMinHeight = 60;

  //mouse tool is active when it's picked or before anything else is picked
  const mouseActive = (activeTool === null || activeTool === "mouse-icon");

  //keep track of current move or resize
  const dragReference = useRef(null);

  //ignores double clicking right after drag
  const justDraggedRef = useRef(false);

  //keep track of undo and redo stack
  const pastRef = useRef([]);
  const futureRef = useRef([]);

  //keep track of newest box and line
  const boxesRef = useRef([]);
  const linesRef = useRef([]);
  boxesRef.current = boxes;
  linesRef.current = lines;

  //keeping an undo stack
  function saveHistory(snapshot = {boxes: boxesRef.current, lines: linesRef.current}) {
    pastRef.current.push(snapshot);

    //can't remember more than 100 changes
    if (pastRef.current.length > 100) pastRef.current.shift();

    //new changes clears undo stack
    futureRef.current = [];
  }

  //perform one undo
  function undo() {
    const previous = pastRef.current.pop();
    if (!previous) return;
    futureRef.current.push({boxes: boxesRef.current, lines: linesRef.current});
    setBoxes(previous.boxes);
    setLines(previous.lines);
    setSelectedID(null);
    setSelectedLineID(null);
    setSizeMenuOpen(false);
    setLineMenuOpen(false);
    setLineStart(null);
  }

  //perform one redo
  function redo() {
    const next = futureRef.current.pop();
    if (!next) return;
    pastRef.current.push({boxes: boxesRef.current, lines: linesRef.current});
    setBoxes(next.boxes);
    setLines(next.lines);
    setSelectedID(null);
    setSelectedLineID(null);
    setSizeMenuOpen(false);
    setLineMenuOpen(false);
    setLineStart(null);
  }

  //listens for mouse dragging and releasing anywhere on canvas
  useEffect(() => {

    function handleMouseMove(event) {
      //dragging out a new flowchart shape
      const draftInfo = shapeDraftRef?.current;
      if (draftInfo) {
        const cx = event.clientX - draftInfo.left;
        const cy = event.clientY - draftInfo.top;
        const rect = {
          x: Math.min(draftInfo.startX, cx),
          y: Math.min(draftInfo.startY, cy),
          width: Math.abs(cx - draftInfo.startX),
          height: Math.abs(cy - draftInfo.startY)
        };
        draftInfo.rect = rect;
        setShapeDraft(rect);
        return;
      }

      const drag = dragReference.current;
      if (!drag) return;

      //determining if it's just a slight movement or an actual click
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (Math.abs(dx) + Math.abs(dy) >  3) drag.moved = true;

      setBoxes((prev) => prev.map((box) => {
        if (box.id !== drag.id) return box;

        //move textbox to mouse if cursor is on edge of textbox
        if (drag.mode === "move") {
          return {...box, x: drag.startBox.x+dx, y: drag.startBox.y+dy};
        }

        //if dragging the corners, resize according to dragged corner and fix the diagonal corner
        const start = drag.startBox;
        let {x,y,width,height} = start;

        if (drag.corner.includes("e")) width = Math.max(drag.minW,start.width+dx);
        if (drag.corner.includes("s")) height = Math.max(drag.minH,start.height+dy);
        if (drag.corner.includes("w")) {
          width = Math.max(drag.minW,start.width-dx);
          x = start.x+start.width-width;
        }
        if (drag.corner.includes("n")) {
          height = Math.max(drag.minH,start.height-dy);
          y = start.y+start.height-height;
        }

        return {...box,x,y,width,height};
      }));
    }
    
    function handleMouseUp() {
      //finish dragging out a flowchart shape
      const draftInfo = shapeDraftRef.current;
      if (draftInfo) {
        shapeDraftRef.current = null;
        setShapeDraft(null);

        const r = draftInfo.rect;

        //plain click uses default size, otherwise use dragged size
        const dragged = r.width > 5 || r.height > 5;
        const defaults = shapeDefaults[draftInfo.shape];
        const placed = dragged 
        ? {x: r.x, y: r.y, width: Math.max(shapeMinWidth, r.width), height: Math.max(shapeMinHeight, r.height)}
        : {x: draftInfo.startX, y: draftInfo.startY, width: defaults.w, height: defaults.h};
        const id = Date.now();

        saveHistory();
        setBoxes((prev) => [
          ...prev.filter((box) => box.type !== "text" || box.text.trim() !== ""),
          {id, type: "shape", shape: draftInfo.shape, ...placed, text: "", bold: false, fontSize: 18}
        ]);
        setSelectedID(id);
        setActiveTool("mouse-icon");

        //ignore accidental double clicking
        justDraggedRef.current = true;
        setTimeout(() => {justDraggedRef.current = false;}, 0);
        return;
      }

      const drag = dragReference.current;
      if (!drag) return;

      const deleting = drag.corner === "ne" && !drag.moved;
      if (drag.moved || deleting) saveHistory(drag.snapshot);

      if (deleting) {
        setBoxes((prev) => prev.filter((box) => box.id !== drag.id));
        setSelectedID(null);
        setSizeMenuOpen(false);
      }

      dragReference.current = null;
      justDraggedRef.current = true;
      setTimeout(()=> {justDraggedRef.current = false;}, 0);
    }

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  //escape cancels line placement, delete/backspace deletes selected line
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setLineStart(null);
        shapeDraftRef.current = null;
        setShapeDraft(null);
      }

      //don't delete while typing
      const active = document.activeElement;
      const inTextBox = active?.isContentEditable;
      const savedText = boxesRef.current.find((box) => `text-${box.id}` === active?.id)?.text ?? "";
      const typing = inTextBox && active.innerText.trim() != savedText.trim();

      //command z for undo and command shift z for redo
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && ! typing) {
        event.preventDefault();
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
        return;
      }
      
      //delete selected line
      if ((event.key === "Backspace" || event.key === "Delete") && selectedLineID && !typing) {
        saveHistory();
        setLines((prev)=>prev.filter((line)=>line.id!==selectedLineID));
        setSelectedLineID(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedLineID]);

  //focus textbox as soon as it appears on the canvas
  useEffect(() => {
    if (selectedID) document.getElementById(`text-${selectedID}`)?.focus();
  }, [selectedID]);

  //change active tool
  function chooseTool(tool) {
    setActiveTool(tool);
    setColorMenuOpen(false);
    setShapeMenuOpen(false);
    setLineMenuOpen(false);
    setLineStart(null);
  }

  //find the connector handle to snap to starting from most recent box
  function findHoverAnchor(point) {
    for (let i = boxesRef.current.length - 1; i >= 0; i--) {
      const box = boxesRef.current[i];
      const r = boxRect(box);
      const inside = point.x >= r.x - HOVER_MARGIN && point.x <= r.x + r.w + HOVER_MARGIN
                  && point.y >= r.y - HOVER_MARGIN && point.y <= r.y + r.h + HOVER_MARGIN;
      if (inside) return closestAnchor(point, anchorsOf(box));
    }
    return null;
  }

  //find closest connector
  function nearestAnchor(point) {
    let best = null;
    for (const box of boxesRef.current) {
      const found = closestAnchor(point, anchorsOf(box));
      if (found && (!best || found.dist < best.dist)) best = found;
    }
    return best && best.dist <= SNAP_RADIUS ? best : null;
  }

  //connector snapping
  function resolveLinePoint(raw, start) {
    const anchor = nearestAnchor(raw);
    if (anchor) return {x: anchor.x, y: anchor.y, anchor};

    if (start) {
      const dx = Math.abs(raw.x - start.x);
      const dy = Math.abs(raw.y - start.y);
      const angle = Math.atan2(dy, dx) * 180 / Math.PI;
      //horizontal snapping
      if (angle <= SNAP_ANGLE) return {x: raw.x, y: start.y, anchor: null};
      //vertical snapping
      if (angle >= 90 - SNAP_ANGLE) return {x: start.x, y: raw.y, anchor: null};
    }
    return {x: raw.x, y: raw.y, anchor: null};
  }

  //clicking connector handle starts an elbow connector
  function startFromAnchor(event, anchor) {
    event.stopPropagation();
    if (!(activeTool === "connector-icon" && lineType)) setLineType("elbow");
    setActiveTool("connector-icon");
    setLineStart({x: anchor.x, y: anchor.y});
    setLineMenuOpen(false);
    setColorMenuOpen(false);
    setShapeMenuOpen(false);
    setSizeMenuOpen(false);
    setSelectedID(null);
    setSelectedLineID(null);
    setHoverAnchor(null);
  }

  //tracks the beginning of moving/resizing through drag
  function startDrag(event, box, mode, corner) {
    //stop highlighting/changing text, keep textbox selected
    event.preventDefault();
    event.stopPropagation();
    setSelectedID(box.id);
    setSizeMenuOpen(false);

    //each type of box has its own min values
    let minW = minWidth;
    let minH = minHeight;
    if (box.type==="sticky") {
      minW = stickyMin;
      minH = stickyMin;
    }
    if(box.type === "shape") {
      minW = shapeMinWidth;
      minH = shapeMinHeight;
    }
    
    dragReference.current = {
      id: box.id,
      mode,
      corner,
      startX: event.clientX,
      startY: event.clientY,
      startBox: {x: box.x, y: box.y, width: box.width, height: box.height},
      minW: minW,
      minH: minH,
      snapshot: {boxes: boxesRef.current, lines: linesRef.current},
      moved: false
    };
  }

  //saves users text input in the correct textbox
  function updateText(id, text) {
    //if text changed, add to undo stack
    const current = boxesRef.current.find((box) => box.id === id);
    if (!current || current.text === text) return;
    saveHistory();
    setBoxes((prev) => prev.map((box) => (box.id === id ? {...box, text} : box)));
  }

  //change all text in a textbox to bold
  function toggleBold(id) {
    saveHistory();
    setBoxes((prev) => prev.map((box) => (box.id === id ? {...box, bold: !box.bold} : box)));
  }

  //set size of given textbox and close popup
  function changeSize(id, fontSize) {
    saveHistory();
    setBoxes((prev) => prev.map((box) => (box.id === id ? {...box,fontSize} : box)));
    setSizeMenuOpen(false);
  }

  function handleCanvasClicked(event) {
    //ignores click right after dragging
    if (justDraggedRef.current) return;
    
    setSizeMenuOpen(false);

    //close popups
    if (colorMenuOpen || shapeMenuOpen || lineMenuOpen) {
      setColorMenuOpen(false);
      setShapeMenuOpen(false);
      setLineMenuOpen(false);
      return;
    }

    //remove empty textbox
    const keep = (box) => box.type !== "text" || box.text.trim() !== "";

    if (activeTool === "tool-text") {
      //draw the textbox by getting current bounding rectangle
      const rect = event.currentTarget.getBoundingClientRect();
      const id = Date.now();

      saveHistory();

      //default is blank text
      setBoxes((prev) => [
        ...prev.filter(keep),
        {
          id,
          type: "text",
          x : event.clientX - rect.left,
          y : event.clientY - rect.top,
          width: 180,
          height: 56,
          text: "",
          bold: false,
          fontSize: 24
        },
      ]);

      setSelectedID(id);
      setActiveTool("mouse-icon");
    } else if (activeTool === "sticky-icon" && stickyColor) {
      //places sticky aligned with the cursor with the picked color
      const rect = event.currentTarget.getBoundingClientRect();
      const id = Date.now();

      saveHistory();

      setBoxes((prev) => [
        ...prev.filter(keep), {
          id,
          type: "sticky",
          x : event.clientX - rect.left,
          y : event.clientY - rect.top,
          width: 160,
          height: 160,
          text: "",
          color: stickyColor
        }
      ]);
      setSelectedID(id);
      setActiveTool("mouse-icon");
    } else if (activeTool === "connector-icon" && lineType) {
      const rect = event.currentTarget.getBoundingClientRect();
      const raw = {x: event.clientX - rect.left, y: event.clientY - rect.top};

      //redraw based on snapping
      const point = resolveLinePoint(raw, lineStart);

      if (!lineStart) {
        //first click determines the start point
        setLineStart({x: point.x, y: point.y});
      } else {
        //second click determines the end point
        const id = Date.now();
        saveHistory();
        setLines((prev) => [
          ...prev,
          {id, type: lineType, x1: lineStart.x, y1: lineStart.y, x2: point.x, y2: point.y}
        ]);
        setLineStart(null);
        setActiveTool("mouse-icon");
      }
    } else {
      //if we are not using textbox tool just clear the empty textboxes
      setBoxes((prev)=>prev.filter(keep));
      setSelectedID(null);
      setSelectedLineID(null);
    }
  }

  //preview for where the line would end
  const endPreview = activeTool  === "connector-icon" && lineStart && canvasPos
      ? resolveLinePoint(canvasPos, lineStart)
      : null;

  //determine which connector handle to draw
  let dot = null;
  if (activeTool === "connector-icon" && lineStart) {
    dot = endPreview?.anchor ?? null;
  } else if (hoverAnchor && (mouseActive || activeTool === "connector-icon") 
    && boxes.some((box) => box.id === hoverAnchor.boxID)) {
      dot = hoverAnchor;
    }

  //function to convert canvas to PDF
  async function downloadPDF() {
    console.log("download clicked, ref:", canvasRef.current);
    const el = canvasRef.current;
    if (!el) {
      console.error("canvasRef is not attached to the canvas div");
      return;
    }
    
    try {
      const SCALE = 2;
      const image = await html2canvas(el, {
        scale: SCALE,
        backgroundColor: "#ffffff",
        //only convert effective content and no edit UI
        onclone: (doc) => {
          const style = doc.createElement("style");
          style.textContent = `
            .handle, .bold-button, .size-button, .size-menu,
            .connect-dot, .line-selected { display: none !important; }
            .text-wrap.selected { outline: none !important; }
          `;
          doc.head.appendChild(style);
        }
      });
      console.log("captured", image.width, image.height);
    
      const w = image.width / SCALE;
      const h = image.height / SCALE;
      const pdf = new jsPDF({
        orientation: w >= h ? "landscape" : "portrait",
        unit: "px",
        format: [w, h],
        hotfixes: ["px_scaling"]
      });
      pdf.addImage(image.toDataURL("image/png"), "PNG", 0, 0, w, h);
      pdf.save("final-project.pdf");
    } catch (error) {
      console.error("PDF export failed:", error);
    }
  }

  return (
    <div>
      {/*Drawing the canvas for the textbox and stickies*/}
      <div ref = {canvasRef} className = {`canvas ${activeTool === "tool-text" ? "text-mode" : ""} 
      ${activeTool === "connector-icon" ? "line-mode" : ""} 
      ${activeTool === "flowchart-shape" && shapeType ? "shape-mode" : ""}`}
      //handles placing a fowchart shapes after dragging
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        if (activeTool !== "flowchart-shape" || !shapeType || shapeMenuOpen) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const startX = event.clientX - rect.left;
        const startY = event.clientY - rect.top;
        shapeDraftRef.current = {
          shape: shapeType, startX, startY, left: rect.left, top: rect.top,
          rect: {x: startX, y: startY, width: 0, height: 0}
        };
        setShapeDraft({x: startX, y: startY, width: 0, height: 0});
      }}
      //keep mouse shape and keep track of its position
      onMouseMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const point = {x: event.clientX - rect.left, y: event.clientY - rect.top}
        setCursorPos({x: event.clientX, y: event.clientY});
        setCanvasPos(point);

        //don't show connector handle while dragging
        if (dragReference.current || !(mouseActive || activeTool === "connector-icon")) {
          setHoverAnchor(null);
        } else {
          setHoverAnchor(findHoverAnchor(point));
        }
      }}

      onMouseLeave={()=> {
        setCursorPos(null);
        setCanvasPos(null);
        setHoverAnchor(null);
      }}
      onClick = {handleCanvasClicked}
      >
        {/*The layer below boxes that contains the lines */}
        <svg className = "line-layer">
          <defs>
            {/*arrowhead for finished lines */}
            <marker
              id = "arrowhead"
              markerWidth= "12"
              markerHeight= "12"
              refX = "10"
              refY = "6"
              orient = "auto"
              markerUnits = "userSpaceOnUse"
            >
              <path d = "M2 1 L 10 6 L2 11" fill = "none" stroke = "#333333" strokeWidth = "2" strokeLinecap = "round" strokeLinejoin= "round"/>
            </marker>

            {/*transparent arrowhead for preview lines */}
            <marker
              id = "arrowhead-ghost"
              markerWidth= "12"
              markerHeight= "12"
              refX = "10"
              refY = "6"
              orient = "auto"
              markerUnits = "userSpaceOnUse"
            >
              <path d = "M2 1 L 10 6 L2 11" fill = "none" stroke = "#333333" strokeWidth = "2" strokeLinecap = "round" strokeLinejoin= "round" opacity = "0.4" />
            </marker>
          </defs>

          {/*the finished lines*/}
        {lines.map((line) => {
          const d = linePath(line.type, {x: line.x1, y: line.y1}, {x: line.x2, y: line.y2});
          return (
            <g key = {line.id}>
              {/*blue glow behind the selected line*/}
              {line.id === selectedLineID && <path d = {d} className = "line-selected" />}

              <path
                d = {d}
                className = "line-path"
                markerEnd = {line.type !== "line" ? "url(#arrowhead)" : undefined}
              />

              {/*wide invisible path that makes the line easy to click, only works with the mouse tool*/}
              <path
                d = {d}
                className = "line-hit"
                style = {{pointerEvents: mouseActive ? "stroke" : "none"}}
                onClick = {(event) => {
                  event.stopPropagation();
                  setSelectedLineID(line.id);
                  setSelectedID(null);
                  setSizeMenuOpen(false);
                }}
              />
            </g>
          );
        })}

        {/*draw the start point and a preview line */}
        {activeTool === "connector-icon" && lineType && lineStart && !lineMenuOpen && (
          <>
            {endPreview && (
              <path
                d = {linePath(lineType, lineStart, endPreview)}
                className = "line-ghost"
                markerEnd = {lineType !== "line" ? "url(#arrowhead-ghost)" : undefined}
              />
            )}
            {/*soft halo plus a white circle with an outline for the starting point*/}
            <circle cx = {lineStart.x} cy = {lineStart.y} r = "12" className = "line-dot-halo" />
            <circle cx = {lineStart.x} cy = {lineStart.y} r = "6" className = "line-dot" />
          </>
        )}
        </svg>

       {boxes.map((box) => (
        <div
          //gives unique id to the current object
          key = {box.id}
          id = {`box-${box.id}`}
          className = {`text-wrap ${box.type === "sticky" ? "sticky" : ""} ${box.type === "shape" ? `shape shape-${box.shape}` : ""} ${box.id === selectedID ? "selected" : ""} ${mouseActive ? "movable" : ""}`}
          style={{
            left: box.x,
            top: box.y,
            width: box.width,
            minHeight: box.height,
            backgroundColor: box.type === "sticky" ? box.color : undefined
          }}

          //pressing the edge moves the textbox
          onMouseDown={(event) => {
            if (mouseActive && event.target === event.currentTarget) {
              startDrag(event,box,"move");
            }
          }}

          //clicking stops event from reaching the canvas which would deselect the textbox
          onClick = {(event) =>{
            event.stopPropagation();
            if (justDraggedRef.current) return;
            setSelectedID(box.id);
            setSelectedLineID(null);
            setSizeMenuOpen(false);
          }}
        >
          {/* Draw the shape behind the text*/}
          {box.type === "shape" && (
            <ShapeSvg shape = {box.shape} className = "shape-graphic" />
          )}

          {/*where the user types text*/}
          <div
            id = {`text-${box.id}`}
            className = "text-box"

            //let's user edit object
            contentEditable
            suppressContentEditableWarning
            style = {{fontWeight:box.bold ? 700 : 400, fontSize: box.type === "sticky" ? 20 : box.fontSize}}

            //saves user input when they click away
            onBlur = {(event) => updateText(box.id,event.currentTarget.innerText)}
          >
          {box.text}
          </div>

          {/*corner handles, visible when using mouse tool */}
          {box.id === selectedID && mouseActive && CORNERS.map((corner) => (
            <div
              key = {corner}
              className = {`handle ${corner}`}
              onMouseDown= {(event) => startDrag(event,box,"resize",corner)}
            >
              {corner === "ne" && "x"}
            </div>
          ))}
       </div>
       ))} 

       {/*Draw the preview for dragged shape */}
      {shapeDraft && (
        <div
          className = "shape-preview"
          style = {{left: shapeDraft.x, top: shapeDraft.y, width: shapeDraft.width, height: shapeDraft.height}}
        >
          <ShapeSvg shape = {shapeType} className = "shape-graphic" />
        </div>
      )}

      {/*Draw the connector handle*/}
      {dot && (
        <div
          className = {`connect-dot ${lineStart ? "snap" : ""}`}
          style = {{left: dot.x-10, top: dot.y-10}}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event)=>startFromAnchor(event,dot)}
        >
          +
        </div>
      )}

       {/*Draw the bold toggle */}
       {canFormat && (
        <button
          className= {`bold-button ${selected.bold ? "active" : ""}`}
          style = {{left:selected.x,top:selected.y-44}}
          //Keep textbox focused when bold button is pressed
          onMouseDown={(event)=>event.preventDefault()}
          onClick ={(event)=>{
            event.stopPropagation();
            toggleBold(selected.id);
          }}
        >
          B
        </button>
       )}

       {/*Draw the size button*/}
       {canFormat && (
        <button
          className= "size-button"
          style = {{left:selected.x+40,top:selected.y-44}}

          onMouseDown={(event)=>event.preventDefault()}

          //when clicked, stop event from reaching the canvas and flip the state of whether the menu is open
          onClick ={(event)=>{
            event.stopPropagation();
            setSizeMenuOpen(!sizeMenuOpen);
          }}
        >
          {/*Draw size label according to current selected textbox's font size*/}
          {sizeOptions.find((option)=>option.px === selected.fontSize)?.label}
        </button>
       )}

       {/*Draw the size popup which closes as soon as a size is picked*/}
       {canFormat && sizeMenuOpen && (
        <div
          className= "size-menu"
          style = {{left:selected.x+40,top:selected.y-84}}
        >
          {sizeOptions.map((option) => (
            <button
              key = {option.label}
              className = {`size-option ${selected.fontSize === option.px ? "active" : ""}`}
              onMouseDown = {(event) => event.preventDefault()}

              //when the size popup button is clicked, change size accordingly
              onClick = {(event) => {
                event.stopPropagation()
                changeSize(selected.id, option.px);
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
       )}
      </div>

      <div className = 'toolbar'>
        {/*drawing the mouse tool*/}
        <button
          className ={`tool ${activeTool === "mouse-icon" ? "active" : ""}`}
          onClick={()=>chooseTool("mouse-icon")}
        >
          <img className= "mouse-icon" src={mouse} alt="mouse tool" />
        </button>
        

        {/*drawing the tool divider*/}
        <div className = 'divider'></div>

        {/*Drawing the flowchart shape tool with the popup menu */}
        <div className = "flowchart-wrap">
          <button
            className = {`tool ${activeTool === "flowchart-shape" ? "active" : ""}`}
            onClick = {() => {
              setActiveTool("flowchart-shape");
              setShapeMenuOpen(true);
              setColorMenuOpen(false);
              setLineMenuOpen(false);
              setLineStart(null);
            }}
          >
            <svg width = "44" height = "44" viewBox = "0 0 44 44">
              <polygon
              points = "22,11 43,22 22,33 1,22"
              fill = "white"
              stroke = "#333333"
              strokeWidth= "1.5"
              strokeLinejoin="round"
              />
            </svg>
          </button>

          {/*Draw the popup menu*/}
          {shapeMenuOpen && (
            <div className = "shape-menu">
              {shapeOptions.map((option) => (
                <button
                  key = {option.key}
                  className = {`shape-option ${shapeType === option.key ? "active" : ""}`}
                  title = {option.name}
                  aria-label = {`${option.name} shape`}
                  onClick = {() => {
                    setShapeType(option.key);
                    setShapeMenuOpen(false);
                  }}
                >
                  <ShapeSvg shape = {option.key} className = "shape-icon" />
                </button>
              ))}
            </div>
          )}
        </div>


        {/*drawing the text tool*/}
        <button
          className ={`tool ${activeTool === "tool-text" ? "active" : ""}`}
          onClick={()=>chooseTool("tool-text")}
        >
          <div className = 'tool-text'>T</div>
        </button>      

        {/*drawing the sticky note tool, with its color popup centered above it*/}
        <div className = "sticky-wrap">
          <button
            className ={`tool ${activeTool === "sticky-icon" ? "active" : ""}`}
            onClick={()=>{
              setActiveTool("sticky-icon");
              setColorMenuOpen(true);
              setShapeMenuOpen(false);
              setLineMenuOpen(false);
              setLineStart(null);
            }}
          >
            <img className="sticky-icon" src={sticky} alt="sticky note tool" />
          </button>

          {/*Draw the popup menu for choosing sticky note's color */}
          {colorMenuOpen && (
            <div className = "color-menu">
              {stickyColors.map((color) => (
                <button
                  key = {color.name}
                  className = {`color-swatch ${stickyColor === color.hex ? "active" : ""}`}
                  style = {{backgroundColor: color.hex}}
                  aria-label = {`${color.name} sticky note`}
                  onClick = {() => {
                    setStickyColor(color.hex);
                    setColorMenuOpen(false);
                  }}
                />
              ))}
            </div>
          )}
        </div>

        {/*drawing the connector tool, with its line popup centered above it*/}
        <div className = "line-wrap">
          <button
            className ={`tool ${activeTool === "connector-icon" ? "active" : ""}`}
            onClick={()=>{
              setActiveTool("connector-icon");
              setLineMenuOpen(true);
              setColorMenuOpen(false);
              setShapeMenuOpen(false);
              setLineStart(null);
            }}
          >
            <img className="connector-icon" src={connector} alt="connector tool" />
          </button>

          {/*Draw the popup menu for choosing a kind of line, it closes as soon as one is picked*/}
          {lineMenuOpen && (
            <div className = "line-menu">
              {lineOptions.map((option) => (
                <button
                  key = {option.key}
                  className = {`line-option ${lineType === option.key ? "active" : ""}`}
                  title = {option.name}
                  aria-label = {option.name}
                  onClick = {() => {
                    setLineType(option.key);
                    setLineMenuOpen(false);
                  }}
                >
                  {/*a small drawing of each kind of line*/}
                  <svg className = "line-icon" viewBox = "0 0 40 26">
                    <path
                      d = {linePath(option.key, {x: 4, y: 21}, {x: 34, y: 5})}
                      className = "line-path"
                      markerEnd = {option.key !== "line" ? "url(#arrowhead)" : undefined}
                    />
                  </svg>
                </button>
              ))}
            </div>
          )}
        </div>

        {/*drawing the divider between the connector tool and download*/}
        <div className = 'divider'></div>

        {/*drawing the download pdf button*/}
        <button className = "tool" onClick = {downloadPDF} title = "Download as PDF" aria-label = "Download as PDF">
          <svg width = "44" height = "44" viewBox = "0 0 44 44" fill = "none"
            stroke = "#333333" strokeWidth = "2.5" strokeLinecap = "round" strokeLinejoin = "round">
            <path d = "M22 8 V28" />
            <path d = "M13 20 L22 29 L31 20" />
            <path d = "M10 35 H34" />
          </svg>
        </button>
      </div>

      {/*Draw picked color square under cursor */}
      {activeTool === "sticky-icon" && stickyColor && cursurPos && !colorMenuOpen && (
        <div
          className = "sticky-cursor"
          style = {{left: cursurPos.x+2, top: cursurPos.y+22, backgroundColor: stickyColor}}
        />
      )}

      {/*Draw picked flowchart shape under cursor */}
      {activeTool === "flowchart-shape" && shapeType && cursurPos && !shapeMenuOpen && !shapeDraft && (
        <div
          className = "shape-cursor"
          style = {{left: cursurPos.x+2, top: cursurPos.y+22}}
        >
          <ShapeSvg shape = {shapeType} className = "shape-icon" />
        </div>
      )}
    </div>
  );
}