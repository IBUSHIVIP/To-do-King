param(
  [int]$Tick = 5,        # seconds between scans (fallback polling, events handle the fast path)
  [switch]$Once,         # scan once, print one snapshot, exit (testing)
  [switch]$EvenIfSame    # always print snapshots (debug)
)

$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

# ---------------------------------------------------------------------------
# Fast path: enumerate PnP devices straight through SetupAPI / cfgmgr32.
# Get-PnpDevice under PowerShell 5.1 costs ~2.7s per call on this machine,
# which is far too much for an always-on widget. This does the same job in
# tens of milliseconds and reads the device properties we need in the same
# pass: friendly name, descriptor product string, manufacturer, driver,
# parent node, problem code, port, battery level.
# ---------------------------------------------------------------------------
$cs = @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class TdkDev
{
    const int DIGCF_PRESENT = 0x2;
    const int DIGCF_ALLCLASSES = 0x4;

    const int SPDRP_DEVICEDESC = 0x0;
    const int SPDRP_SERVICE = 0x4;
    const int SPDRP_CLASS = 0x7;
    const int SPDRP_MFG = 0xB;
    const int SPDRP_FRIENDLYNAME = 0xC;
    const int SPDRP_LOCATION_INFORMATION = 0xD;

    [StructLayout(LayoutKind.Sequential)]
    public struct SP_DEVINFO_DATA
    {
        public int cbSize;
        public Guid ClassGuid;
        public int DevInst;
        public IntPtr Reserved;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct DEVPROPKEY
    {
        public Guid fmtid;
        public int pid;
    }

    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr SetupDiGetClassDevs(IntPtr classGuid, IntPtr enumerator, IntPtr hwnd, int flags);

    [DllImport("setupapi.dll", SetLastError = true)]
    static extern bool SetupDiEnumDeviceInfo(IntPtr set, int index, ref SP_DEVINFO_DATA data);

    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool SetupDiGetDeviceRegistryProperty(IntPtr set, ref SP_DEVINFO_DATA data,
        int property, out int regType, byte[] buffer, int size, out int required);

    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool SetupDiGetDeviceInstanceId(IntPtr set, ref SP_DEVINFO_DATA data,
        StringBuilder id, int size, out int required);

    [DllImport("setupapi.dll", SetLastError = true)]
    static extern bool SetupDiDestroyDeviceInfoList(IntPtr set);

    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool SetupDiGetDevicePropertyW(IntPtr set, ref SP_DEVINFO_DATA data, ref DEVPROPKEY key,
        out int propType, byte[] buffer, int size, out int required, int flags);

    [DllImport("cfgmgr32.dll")]
    static extern int CM_Get_Parent(out uint parent, uint devInst, int flags);

    [DllImport("cfgmgr32.dll", CharSet = CharSet.Unicode)]
    static extern int CM_Get_Device_IDW(uint devInst, StringBuilder buffer, int bufferLen, int flags);

    [DllImport("cfgmgr32.dll")]
    static extern int CM_Get_DevNode_Status(out uint status, out uint problem, uint devInst, int flags);

    // ---- 2.4G mouse battery: the receiver exposes one vendor feature report
    //      (id 0x0F, 33 bytes) and Windows has no battery property at all for it,
    //      so the level has to come straight out of that frame. Offset inferred
    //      from the vendor tool (CBMouse.exe, also HidD_GetFeature/SetFeature).
    [DllImport("setupapi.dll", EntryPoint = "SetupDiGetClassDevsW", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr SetupDiGetClassDevsGuid(ref Guid guid, IntPtr enumerator, IntPtr hwnd, int flags);

    [DllImport("setupapi.dll", SetLastError = true)]
    static extern bool SetupDiEnumDeviceInterfaces(IntPtr set, IntPtr devInfo, ref Guid guid, int index, IntPtr data);

    [DllImport("setupapi.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool SetupDiGetDeviceInterfaceDetail(IntPtr set, IntPtr data, IntPtr detail, int size, out int required, IntPtr info);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr CreateFileW(string path, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr tmpl);

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool CloseHandle(IntPtr handle);

    [DllImport("hid.dll", SetLastError = true)]
    static extern bool HidD_GetAttributes(IntPtr handle, byte[] attr);

    [DllImport("hid.dll", SetLastError = true)]
    static extern bool HidD_GetFeature(IntPtr handle, byte[] buffer, int length);

    public static byte[] VendorStatus(int vid, int pid)
    {
        Guid hid = new Guid("4d1e55b2-f16f-11cf-88cb-001111000030");
        IntPtr set = SetupDiGetClassDevsGuid(ref hid, IntPtr.Zero, IntPtr.Zero, 0x12);
        if (set == new IntPtr(-1)) return null;
        IntPtr data = Marshal.AllocHGlobal(64);
        byte[] found = null;
        for (int i = 0; ; i++)
        {
            Marshal.WriteInt32(data, 32);
            if (!SetupDiEnumDeviceInterfaces(set, IntPtr.Zero, ref hid, i, data)) break;
            int need;
            SetupDiGetDeviceInterfaceDetail(set, data, IntPtr.Zero, 0, out need, IntPtr.Zero);
            if (need <= 0) continue;
            IntPtr buf = Marshal.AllocHGlobal(need);
            Marshal.WriteInt32(buf, IntPtr.Size == 8 ? 8 : 6);
            string path = null;
            if (SetupDiGetDeviceInterfaceDetail(set, data, buf, need, out need, IntPtr.Zero))
                path = Marshal.PtrToStringUni(new IntPtr(buf.ToInt64() + 4));
            Marshal.FreeHGlobal(buf);
            if (path == null) continue;
            IntPtr h = CreateFileW(path, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
            if (h == new IntPtr(-1)) continue;
            byte[] attr = new byte[12];
            if (HidD_GetAttributes(h, attr) && BitConverter.ToUInt16(attr, 4) == vid && BitConverter.ToUInt16(attr, 6) == pid)
            {
                byte[] feat = new byte[33];
                feat[0] = 0x0F;                 // the only feature report this receiver has
                if (HidD_GetFeature(h, feat, feat.Length)) found = feat;
            }
            CloseHandle(h);
            if (found != null) break;
        }
        Marshal.FreeHGlobal(data);
        SetupDiDestroyDeviceInfoList(set);
        return found;
    }

    static readonly DEVPROPKEY KeyBusDesc = MakeKey("540B947E-8B40-45BC-A8A2-6A0B894CBDA2", 4);
    static readonly DEVPROPKEY KeyLocation = MakeKey("A45C254E-DF1C-4EFD-8020-67D146A850E0", 15);
    static readonly DEVPROPKEY KeyArrival = MakeKey("83DA6326-97A6-4088-9453-A1923F573B29", 6);
    static readonly DEVPROPKEY KeyBattery = MakeKey("104EA319-6EE2-4701-BD47-8DDBF425BBE5", 2);

    static DEVPROPKEY MakeKey(string guid, int pid)
    {
        DEVPROPKEY k = new DEVPROPKEY();
        k.fmtid = new Guid(guid);
        k.pid = pid;
        return k;
    }

    public class DevInfo
    {
        public string Id;
        public string Cls;
        public string Name;      // FriendlyName / DeviceDesc
        public string Desc;      // DeviceDesc (registry), reads like "USB Composite Device"
        public string Mfg;       // manufacturer string (often "(Standard ...)")
        public string Service;   // driver service, e.g. usbccgp / HidUsb / usbaudio
        public string Port;      // LocationInformation, e.g. "Port_#0001.Hub_#0004"
        public string BusDesc;   // product string reported by the device itself
        public string Parent;    // instance id of the parent node
        public int Battery = -1; // -1 unknown, otherwise 0-100
        public int Problem = 0;  // CM problem code, 0 = fine
        public long Arrival = 0; // FILETIME ticks (UTC), 0 unknown
    }

    static string Cut(string s)
    {
        int i = s.IndexOf('\0');
        return i >= 0 ? s.Substring(0, i).Trim() : s.Trim();
    }

    static string RegString(IntPtr set, ref SP_DEVINFO_DATA data, int prop)
    {
        int type, need;
        byte[] buf = new byte[2048];
        if (!SetupDiGetDeviceRegistryProperty(set, ref data, prop, out type, buf, buf.Length, out need)) return "";
        if (type != 1) return "";   // REG_SZ only
        return Cut(Encoding.Unicode.GetString(buf));
    }

    static byte[] PropRaw(IntPtr set, ref SP_DEVINFO_DATA data, DEVPROPKEY key, out int propType)
    {
        propType = 0;
        byte[] buf = new byte[1024];
        int need;
        if (!SetupDiGetDevicePropertyW(set, ref data, ref key, out propType, buf, buf.Length, out need, 0)) return null;
        if (need <= 0) return null;
        byte[] outBuf = new byte[Math.Min(need, buf.Length)];
        Array.Copy(buf, outBuf, outBuf.Length);
        return outBuf;
    }

    static string PropString(IntPtr set, ref SP_DEVINFO_DATA data, DEVPROPKEY key)
    {
        int type;
        byte[] b = PropRaw(set, ref data, key, out type);
        if (b == null || type != 0x12) return "";   // DEVPROP_TYPE_STRING
        return Cut(Encoding.Unicode.GetString(b));
    }

    static int PropInt(IntPtr set, ref SP_DEVINFO_DATA data, DEVPROPKEY key)
    {
        int type;
        byte[] b = PropRaw(set, ref data, key, out type);
        if (b == null) return -1;
        // DEVPROP_TYPE_BYTE is 3, not 0x11 (that one is BOOLEAN). The Bluetooth
        // battery (DEVPKEY_Bluetooth_Battery) is a BYTE, so the old check made
        // every headset report "unknown" while Settings showed a level.
        if (type == 3 && b.Length >= 1) return (int)b[0];                           // BYTE
        if (type == 5 && b.Length >= 2) return (int)BitConverter.ToUInt16(b, 0);    // UINT16
        if (type == 7 && b.Length >= 4) return (int)BitConverter.ToUInt32(b, 0);    // UINT32
        if (type == 6 && b.Length >= 4) return BitConverter.ToInt32(b, 0);          // INT32
        if (type == 0x12)
        {
            int v;
            if (int.TryParse(Cut(Encoding.Unicode.GetString(b)), out v)) return v;
        }
        return -1;
    }

    static long PropFileTime(IntPtr set, ref SP_DEVINFO_DATA data, DEVPROPKEY key)
    {
        int type;
        byte[] b = PropRaw(set, ref data, key, out type);
        if (b == null || type != 0x10 || b.Length < 8) return 0;   // DEVPROP_TYPE_FILETIME
        return BitConverter.ToInt64(b, 0);
    }

    static string ParentId(int devInst)
    {
        uint parent;
        if (CM_Get_Parent(out parent, (uint)devInst, 0) != 0) return "";
        StringBuilder sb = new StringBuilder(512);
        if (CM_Get_Device_IDW(parent, sb, sb.Capacity, 0) != 0) return "";
        return sb.ToString();
    }

    static int ProblemCode(int devInst)
    {
        uint status, problem;
        if (CM_Get_DevNode_Status(out status, out problem, (uint)devInst, 0) != 0) return 0;
        return (int)problem;
    }

    // Enumerates every present device once and returns the ones the UI cares about.
    public static DevInfo[] Scan()
    {
        List<DevInfo> list = new List<DevInfo>();
        IntPtr set = SetupDiGetClassDevs(IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, DIGCF_PRESENT | DIGCF_ALLCLASSES);
        if (set == IntPtr.Zero || set == new IntPtr(-1)) return list.ToArray();
        try
        {
            SP_DEVINFO_DATA data = new SP_DEVINFO_DATA();
            data.cbSize = Marshal.SizeOf(typeof(SP_DEVINFO_DATA));
            for (int i = 0; ; i++)
            {
                if (!SetupDiEnumDeviceInfo(set, i, ref data)) break;
                int need;
                StringBuilder sb = new StringBuilder(512);
                if (!SetupDiGetDeviceInstanceId(set, ref data, sb, sb.Capacity, out need)) continue;
                string id = sb.ToString();
                bool usb = id.StartsWith("USB\\VID_", StringComparison.OrdinalIgnoreCase)
                        || id.StartsWith("HID\\VID_", StringComparison.OrdinalIgnoreCase);
                bool bt = id.StartsWith("BTHENUM\\", StringComparison.OrdinalIgnoreCase)
                       || id.StartsWith("BTHLE\\", StringComparison.OrdinalIgnoreCase)
                       || id.StartsWith("BTHHFENUM\\", StringComparison.OrdinalIgnoreCase);
                if (!usb && !bt) continue;

                DevInfo d = new DevInfo();
                d.Id = id;
                d.Cls = RegString(set, ref data, SPDRP_CLASS);
                d.Name = RegString(set, ref data, SPDRP_FRIENDLYNAME);
                d.Desc = RegString(set, ref data, SPDRP_DEVICEDESC);
                if (d.Name.Length == 0) d.Name = d.Desc;
                d.Mfg = RegString(set, ref data, SPDRP_MFG);
                d.Service = RegString(set, ref data, SPDRP_SERVICE);
                d.Port = RegString(set, ref data, SPDRP_LOCATION_INFORMATION);
                if (d.Port.Length == 0) d.Port = PropString(set, ref data, KeyLocation);
                d.BusDesc = PropString(set, ref data, KeyBusDesc);
                d.Battery = PropInt(set, ref data, KeyBattery);
                d.Arrival = PropFileTime(set, ref data, KeyArrival);
                d.Parent = ParentId(data.DevInst);
                d.Problem = ProblemCode(data.DevInst);
                list.Add(d);
            }
        }
        finally
        {
            SetupDiDestroyDeviceInfoList(set);
        }
        return list.ToArray();
    }
}
'@

$fast = $false
try {
  if (-not ('TdkDev' -as [type])) { Add-Type -TypeDefinition $cs -Language CSharp | Out-Null }
  $fast = $true
} catch {
  $fast = $false
}

# ---------------------------------------------------------------------------
# Fallback (no C# available): old Get-PnpDevice path, slower and with fewer
# fields, but the UI degrades instead of going blank.
# ---------------------------------------------------------------------------
$BATT = '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2'
$WANT = @(
  'DEVPKEY_Device_BusReportedDeviceDesc',
  'DEVPKEY_Device_LocationInfo',
  'DEVPKEY_Device_LastArrivalDate',
  'DEVPKEY_Device_Manufacturer',
  'DEVPKEY_Device_Service',
  'DEVPKEY_Device_Parent',
  $BATT
)
$CLASSES = @('Mouse', 'Keyboard', 'HIDClass', 'MEDIA', 'AudioEndpoint', 'Bluetooth', 'XboxComposite', 'USB', 'System')
$cache = @{}

function Load-Props([string[]]$ids) {
  if (-not $ids -or $ids.Count -eq 0) { return }
  $rows = Get-PnpDeviceProperty -InstanceId $ids -ErrorAction SilentlyContinue
  foreach ($r in $rows) {
    if ($WANT -notcontains $r.KeyName) { continue }
    $v = $r.Data
    if ($null -eq $v -or "$v" -eq '') { continue }
    if (-not $cache.ContainsKey($r.InstanceId)) { $cache[$r.InstanceId] = @{} }
    $cache[$r.InstanceId][$r.KeyName] = $v
  }
  foreach ($id in $ids) { if (-not $cache.ContainsKey($id)) { $cache[$id] = @{} } }
}

function Get-NodesSlow {
  $present = Get-PnpDevice -PresentOnly -Class $CLASSES
  $rows = New-Object System.Collections.ArrayList
  foreach ($p in $present) {
    $m = [regex]::Match($p.InstanceId, '^USB\\VID_([0-9A-Fa-f]{4})&PID_([0-9A-Fa-f]{4})')
    $bt = $p.InstanceId -like 'BTHENUM\*' -or $p.InstanceId -like 'BTHLE\*' -or $p.InstanceId -like 'BTHHFENUM\*'
    if (-not $m.Success -and -not $bt) { continue }
    if (-not $cache.ContainsKey($p.InstanceId)) { $null = (Load-Props @($p.InstanceId)) }
    $own = $cache[$p.InstanceId]
    $rows.Add([pscustomobject]@{
      Id = $p.InstanceId
      Cls = [string]$p.Class
      Name = [string]$p.FriendlyName
      Desc = [string]$p.FriendlyName
      Mfg = $(if ($own) { [string]$own['DEVPKEY_Device_Manufacturer'] } else { '' })
      Service = $(if ($own) { [string]$own['DEVPKEY_Device_Service'] } else { '' })
      BusDesc = $(if ($own) { [string]$own['DEVPKEY_Device_BusReportedDeviceDesc'] } else { '' })
      Port = $(if ($own) { [string]$own['DEVPKEY_Device_LocationInfo'] } else { '' })
      Parent = $(if ($own) { [string]$own['DEVPKEY_Device_Parent'] } else { '' })
      Arrival = 0
      Problem = $(if ($p.Status -ne 'OK' -and $p.Status) { 1 } else { 0 })
      Battery = $(if ($own -and $own[$BATT]) { [int]$own[$BATT] } else { -1 })
    })
  }
  return $rows
}

function Get-Nodes {
  if ($fast) {
    try { return @([TdkDev]::Scan()) } catch { return (Get-NodesSlow) }
  }
  return (Get-NodesSlow)
}

# ---------------------------------------------------------------------------
# Vendor names live in the renderer (VID table, so the Chinese names stay in
# one place); this script only reports the raw manufacturer string and the IDs.
# ---------------------------------------------------------------------------


# ---------------------------------------------------------------------------
# Grouping: one row per physical device.
#   - USB: instance id USB\VID_xxxx&PID_xxxx\<serial>; its interfaces (&MI_xx),
#     HID collections and hub children are folded into it as capabilities
#   - Bluetooth: several nodes per device, grouped by the 12-hex address
# ---------------------------------------------------------------------------
function Descendants {
  param($id, $byParent, [int]$depth = 0)
  if ($depth -gt 4) { return @() }
  $out = New-Object System.Collections.ArrayList
  if (-not $byParent.ContainsKey($id)) { return $out }
  foreach ($c in $byParent[$id]) {
    if ($c.Id -match '&MI_' -or $c.Id -like 'HID\*' -or $c.Id -like 'BTHENUM\*') {
      $null = $out.Add($c)
      foreach ($g in (Descendants $c.Id $byParent ($depth + 1))) { $null = $out.Add($g) }
    }
  }
  return $out
}

# How many real peripherals hang off this hub (recursively, through nested hubs).
function Count-Down {
  param($id, $byParent, [int]$depth = 0)
  if ($depth -gt 3) { return 0 }
  if (-not $byParent.ContainsKey($id)) { return 0 }
  $n = 0
  foreach ($c in $byParent[$id]) {
    if ($c.Id -notmatch '^USB\\VID_[0-9A-Fa-f]{4}&PID_[0-9A-Fa-f]{4}\\') { continue }
    if (Is-Hub $c) { $n += (Count-Down $c.Id $byParent ($depth + 1)) }
    else { $n += 1 }
  }
  return $n
}

function Is-Hub($n) {
  if (-not $n) { return $false }
  if ($n.Service -eq 'USBHUB3' -or $n.Service -eq 'usbhub') { return $true }
  return ([string]$n.Cls -eq 'USB' -and [string]$n.Name -match 'Hub')
}

function Get-Caps($self, $kids) {
  $caps = New-Object System.Collections.ArrayList
  $add = {
    param($k)
    if (-not $caps.Contains($k)) { $null = $caps.Add($k) }
  }
  $all = @($self) + @($kids)
  foreach ($n in $all) {
    $nm = ([string]$n.Name + ' ' + [string]$n.Desc)
    switch ([string]$n.Cls) {
      'Keyboard' { & $add 'keyboard' }
      'Mouse'    { & $add 'mouse' }
      'MEDIA'    { & $add 'audio' }
      'AudioEndpoint' { & $add 'audio' }
      'XboxComposite' { & $add 'gamepad' }
      'Camera'   { & $add 'camera' }
      'Bluetooth' { & $add 'btradio' }
    }
    if ($nm -match 'HID-compliant mouse') { & $add 'mouse' }
    if ($nm -match 'HID Keyboard|HID-compliant keyboard') { & $add 'keyboard' }
    if ($nm -match 'consumer control') { & $add 'media' }
    if ($nm -match 'system control') { & $add 'systemkey' }
    if ($nm -match 'vendor-defined') { & $add 'vendor' }
    if ($nm -match 'wireless radio control') { & $add 'radio' }
  }
  return $caps
}

function Get-Kinds($caps) {
  $kinds = New-Object System.Collections.ArrayList
  foreach ($c in $caps) {
    switch ($c) {
      'keyboard' { if (-not $kinds.Contains('keyboard')) { $null = $kinds.Add('keyboard') } }
      'mouse'    { if (-not $kinds.Contains('mouse')) { $null = $kinds.Add('mouse') } }
      'audio'    { if (-not $kinds.Contains('audio')) { $null = $kinds.Add('audio') } }
      'gamepad'  { if (-not $kinds.Contains('gamepad')) { $null = $kinds.Add('gamepad') } }
      'camera'   { if (-not $kinds.Contains('camera')) { $null = $kinds.Add('camera') } }
    }
  }
  if ($kinds.Count -eq 0) { $null = $kinds.Add('other') }
  return $kinds
}

# Bluetooth address of a BTH* node. Shapes seen on this machine:
#   BTHENUM\DEV_<addr>\...                      (the device node itself)
#   BTHLE\DEV_<addr>\...
#   BTHENUM\{<service guid>}_LOCALMFG&xxxx\<inst>#...#<addr>_C00000000
# The 12-hex tail of a service GUID (00805F9B34FB) must never be taken for an
# address: doing so merges every node of the radio into one fake device. So the
# GUIDs are stripped first and then the last 12-hex token is used.
function Get-BtAddr([string]$id) {
  if (-not $id) { return '' }
  $m = [regex]::Match($id, 'DEV_([0-9A-Fa-f]{12})')
  if ($m.Success) { return $m.Groups[1].Value.ToUpper() }
  $s = [regex]::Replace($id, '\{[0-9A-Fa-f-]{36}\}', '')
  $ms = [regex]::Matches($s, '(?<![0-9A-Fa-f])([0-9A-Fa-f]{12})(?![0-9A-Fa-f])')
  if ($ms.Count -gt 0) { return $ms[$ms.Count - 1].Groups[1].Value.ToUpper() }
  return ''
}

# D84A83B429EF -> D8:4A:83:B4:29:EF (that is how the address is written everywhere else)
function BtMac([string]$addr) {
  if (-not $addr) { return '' }
  return [regex]::Replace($addr, '([0-9A-F]{2})(?!$)', '$1:')
}

function Vendor-Of($mfg) {
  $m = [string]$mfg
  # "(Standard USB Host Controller)" / "(Standard system devices)" carry no
  # information about the maker, so they are reported as empty.
  if ($m -and $m -notmatch '^\(' -and $m -ne 'Unknown') { return $m }
  return ''
}

function Build-Devices {
  param($nodes)

  $byParent = @{}
  foreach ($n in $nodes) {
    $p = [string]$n.Parent
    if (-not $p) { continue }
    if (-not $byParent.ContainsKey($p)) { $byParent[$p] = New-Object System.Collections.ArrayList }
    $null = $byParent[$p].Add($n)
  }
  $byId = @{}
  foreach ($n in $nodes) { $byId[[string]$n.Id] = $n }

  $out = New-Object System.Collections.ArrayList

  foreach ($n in $nodes) {
    $m = [regex]::Match($n.Id, '^USB\\VID_([0-9A-Fa-f]{4})&PID_([0-9A-Fa-f]{4})\\')
    if (-not $m.Success) { continue }
    $vid = $m.Groups[1].Value.ToUpper()
    $pid2 = $m.Groups[2].Value.ToUpper()
    $serial = ''
    $sm = [regex]::Match($n.Id, '&PID_[0-9A-Fa-f]{4}\\(.+)$')
    if ($sm.Success) { $serial = $sm.Groups[1].Value }

    $hub = Is-Hub $n
    if ($hub) {
      # Hubs (docks) are listed too: a USB-C dock is exactly what people look
      # for here, and it explains why a device shows "behind hub X".
      $down = Count-Down $n.Id $byParent 0
      $null = $out.Add((New-Dev $n 'hub' 'usb' $vid $pid2 $serial $down ''))
      continue
    }

    # the machine's own Bluetooth radio is not an external device
    if ($n.Service -eq 'BTHUSB' -or $n.Cls -eq 'Bluetooth') { continue }

    $kids = @(Descendants $n.Id $byParent 0)
    $caps = Get-Caps $n $kids
    $kinds = Get-Kinds $caps
    # A composite that carries no input/audio capability at all is noise
    # (e.g. a USB billboard); skip it unless it is something we can name.
    $hasReal = $false
    foreach ($k in $kinds) { if ($k -ne 'other' -and $k -ne 'camera') { $hasReal = $true } }
    if (-not $hasReal -and -not $n.BusDesc) { continue }
    if (-not $hasReal -and $kinds -contains 'camera') { continue }

    $name = [string]$n.BusDesc
    if (-not $name) { $name = [string]$n.Desc }
    if (-not $name) { $name = [string]$n.Name }
    if (-not $name) { continue }

    # connection: Bluetooth / 2.4G receiver / plain USB
    $conn = 'usb'
    if ($name -match 'receiver|wireless|2\.4\s*g|dongle') { $conn = 'radio' }
    elseif (($caps -contains 'vendor') -and ($caps -contains 'keyboard') -and ($caps -contains 'mouse')) { $conn = 'radio' }

    $ifaces = 0
    # interface nodes drop the serial part: USB\VID_x&PID_y&MI_00\...
    $base = $n.Id
    $cut = $base.LastIndexOf('\')
    if ($cut -gt 0) { $base = $base.Substring(0, $cut) }
    foreach ($k in $kids) { if ($k.Id -like "$base&M*") { $ifaces += 1 } }

    $null = $out.Add((New-Dev $n ($kinds -join ',') $conn $vid $pid2 $serial $ifaces (($caps) -join ',')))
  }

  # Bluetooth: one physical headset / mouse shows up as many nodes (device node,
  # A2DP, AVRCP, Hands-Free, GATT stubs). They all carry the same Bluetooth
  # address in their instance id, so group by that address.
  $btGroups = @{}
  foreach ($n in $nodes) {
    if ($n.Id -notlike 'BTHENUM\*' -and $n.Id -notlike 'BTHLE\*' -and $n.Id -notlike 'BTHHFENUM\*') { continue }
    # The DEV_ nodes hold the real device name (Class=Bluetooth); the profile
    # nodes hold the capabilities (MEDIA -> audio, HIDClass/Mouse -> input).
    # Everything else (GAIA / KTV / TEST / GATTBREDR / unnamed "peripheral"
    # stubs with an empty class) is a service artefact and never becomes a row.
    $isHost = ([string]$n.Id -like 'BTHENUM\DEV_*') -or ([string]$n.Id -like 'BTHLE\DEV_*')
    if (-not $isHost) {
      if ([string]$n.Cls -notin @('Mouse', 'Keyboard', 'AudioEndpoint', 'System', 'XboxComposite', 'HIDClass', 'MEDIA')) { continue }
    }
    $addr = Get-BtAddr ([string]$n.Id)
    if (-not $addr) { continue }
    if (-not $btGroups.ContainsKey($addr)) { $btGroups[$addr] = New-Object System.Collections.ArrayList }
    $null = $btGroups[$addr].Add($n)
  }
  foreach ($addr in @($btGroups.Keys)) {
    $group = $btGroups[$addr]
    # Name: the device node first. Profile nodes only as a fallback, because
    # their product string reads "Audio/Video Service" / "AVRCP Transfer",
    # which describes the profile, not the headset.
    $host1 = $null
    foreach ($g in $group) {
      if (([string]$g.Id -like 'BTHENUM\DEV_*') -or ([string]$g.Id -like 'BTHLE\DEV_*')) { $host1 = $g; break }
    }
    $name = ''
    if ($host1) {
      $name = [string]$host1.Name
      if (-not $name) { $name = [string]$host1.Desc }
    }
    if (-not $name) {
      foreach ($g in $group) {
        $t = [string]$g.Name
        if ($t -and $t -notmatch 'Service|Transfer|Hands-Free|Avrcp') { $name = $t; break }
      }
    }
    if (-not $name) {
      foreach ($g in $group) { $t = [string]$g.Name; if ($t) { $name = $t; break } }
    }
    if (-not $name) { continue }
    if ($name -match 'Bluetooth\(R\)|Enumerator|Adapter') { continue }
    $caps = Get-Caps $group[0] @($group)
    $kinds = Get-Kinds $caps
    $batt = -1
    $arrival = 0
    $problem = 0
    foreach ($g in $group) {
      if ($g.Battery -ge 0 -and $batt -lt 0) { $batt = $g.Battery }
      if ($g.Arrival -gt $arrival) { $arrival = $g.Arrival }
      if ($g.Problem -gt $problem) { $problem = $g.Problem }
    }
    $hostNode = $host1
    if (-not $hostNode) { $hostNode = $group[0] }
    $dev = New-Dev $hostNode ($kinds -join ',') 'bt' '' '' (BtMac $addr) 0 ($caps -join ',') $batt $arrival $problem
    $dev['name'] = $name
    $dev['btAddr'] = $addr
    # The host node usually has no service of its own; the loaded profile
    # (BthA2dp / BthHFEnum / HidBth) says more than an empty string.
    $svc = ''
    foreach ($g in $group) {
      $t = [string]$g.Service
      if ($t -and $t -ne 'BTHUSB' -and $t -ne 'BthEnum') { $svc = $t; break }
    }
    if ($svc) { $dev['driver'] = $svc }
    # "Microsoft" here is the Bluetooth stack, not the maker of the headset
    if ([string]$dev['mfg'] -match 'Microsoft') { $dev['mfg'] = ''; $dev['vendor'] = '' }
    $null = $out.Add($dev)
  }

  return $out
}

function New-Dev($n, $kind, $conn, $vid, $pid2, $serial, $ifaces, $caps, $battArg, $arrivalArg, $problemArg) {
  $arrival = $n.Arrival
  if ($PSBoundParameters.ContainsKey('arrivalArg')) { $arrival = $arrivalArg }
  $problem = [int]$n.Problem
  if ($PSBoundParameters.ContainsKey('problemArg')) { $problem = [int]$problemArg }
  $batt = $n.Battery
  if ($PSBoundParameters.ContainsKey('battArg')) { $batt = [int]$battArg }
  $since = ''
  if ($arrival -gt 0) {
    try { $since = [datetime]::FromFileTimeUtc($arrival).ToLocalTime().ToString('o') } catch { $since = '' }
  }
  $battery = $null
  if ($batt -ge 0) { $battery = [int]$batt }

  $port = [string]$n.Port
  $pm = [regex]::Match($port, 'Port_#(\d+)\.Hub_#(\d+)')
  $portNo = -1
  if ($pm.Success) { $portNo = [int]$pm.Groups[1].Value }

  $hubName = ''
  $parentId = [string]$n.Parent
  if ($parentId) {
    $pm2 = [regex]::Match($parentId, '^USB\\ROOT_HUB')
    if ($pm2.Success) {
      $hubName = ''   # parent is the machine's own root hub
    } else {
      # look the parent name up in the node list we already have
      if ($script:byIdCache -and $script:byIdCache.ContainsKey($parentId)) {
        $pt = $script:byIdCache[$parentId]
        $hubName = [string]$pt.BusDesc
        if (-not $hubName) { $hubName = [string]$pt.Name }
      }
    }
  }

  $vendor = Vendor-Of $n.Mfg
  $name = [string]$n.BusDesc
  if (-not $name) { $name = [string]$n.Desc }
  if (-not $name) { $name = [string]$n.Name }

  return [ordered]@{
    id = [string]$n.Id
    name = $name
    model = [string]$n.Desc
    vendor = $vendor
    mfg = [string]$n.Mfg
    kind = $kind
    conn = $conn
    vid = $vid
    pid = $pid2
    serial = $serial
    port = $portNo
    hub = $hubName
    ifaces = [int]$ifaces
    caps = $caps
    driver = [string]$n.Service
    since = $since
    problem = $problem
    battery = $battery
    battFrom = ''
    btAddr = ''
  }
}

# Vendor report battery for 2.4G receivers / wired mice (cached 60s per vid:pid
# so a 5s tick does not keep reopening HID handles)
$vendorBatt = @{}

function Get-VendorBattery([int]$vidNum, [int]$pidNum) {
  $key = ('{0:X4}:{1:X4}' -f $vidNum, $pidNum)
  $slot = $script:vendorBatt[$key]
  if ($slot -and ((Get-Date) - $slot.at).TotalSeconds -le 60) { return $slot.lvl }
  $lvl = $null
  $feat = [TdkDev]::VendorStatus($vidNum, $pidNum)
  if ($feat -and $feat.Length -ge 33 -and $feat[0] -eq 0x0F) {
    $v = [int]$feat[18]
    if ($v -ge 0 -and $v -le 100) { $lvl = $v }
  }
  $script:vendorBatt[$key] = @{ lvl = $lvl; at = (Get-Date) }
  return $lvl
}

$diskCache = $null
$diskAt = [datetime]::MinValue

# Vendors known to report the mouse battery inside a feature report:
# MCHOSE (LB-M1 Pro family, VID 088D)
$MouseVendorVids = @('088D')

function Get-Disks([switch]$Force) {
  if (-not $Force -and $script:diskCache -ne $null -and ((Get-Date) - $script:diskAt).TotalSeconds -lt 30) {
    return $script:diskCache
  }
  $rows = New-Object System.Collections.ArrayList
  foreach ($d in @(Get-CimInstance Win32_DiskDrive | Where-Object { $_.InterfaceType -eq 'USB' })) {
    $model = [string]$d.Model
    $null = $rows.Add([ordered]@{
        id = "DISK\$($d.SerialNumber)"; name = $model; model = $model; vendor = ''; mfg = ''
        kind = 'storage'; conn = 'usb'; vid = ''; pid = ''; serial = [string]$d.SerialNumber
        port = -1; hub = ''; ifaces = 0; caps = ''; driver = 'disk'; since = ''
        problem = 0; battery = $null; battFrom = ''; size = [int64]$d.Size
      })
  }
  $script:diskCache = $rows
  $script:diskAt = Get-Date
  return $rows
}

function Scan([switch]$Force) {
  $nodes = @(Get-Nodes)
  $script:byIdCache = @{}
  foreach ($n in $nodes) { $script:byIdCache[[string]$n.Id] = $n }
  $devices = Build-Devices $nodes
  # 2.4G receiver / wired mouse: Windows has no battery property, read the vendor frame
  foreach ($d in $devices) {
    if ($d.battery -ne $null) { continue }
    if (-not $d.vid) { continue }
    if ($MouseVendorVids -notcontains ([string]$d.vid).ToUpper()) { continue }
    $lvl = Get-VendorBattery ([Convert]::ToInt32([string]$d.vid, 16)) ([Convert]::ToInt32([string]$d.pid, 16))
    if ($lvl -ne $null) { $d.battery = [int]$lvl; $d.battFrom = 'vendor' }
  }
  foreach ($d in (Get-Disks -Force:$Force)) { $null = $devices.Add($d) }
  return $devices
}

function Emit([string]$type, $devices) {
  # ConvertTo-Json in PowerShell 5.1 folds a one-element array into an object, so build the array here.
  $list = @($devices)
  $items = @($list | ForEach-Object { ($_ | ConvertTo-Json -Depth 4 -Compress) })
  $json = '{"type":"' + $type + '","at":"' + (Get-Date).ToString('o') + '","total":' + $list.Count +
          ',"devices":[' + ($items -join ',') + ']}'
  [Console]::Out.WriteLine($json)
  [Console]::Out.Flush()
}

if ($Once) {
  Emit 'snapshot' (Scan -Force)
  exit 0
}

# Arrival/removal events: Win32_DeviceChangeEvent only fires when the device tree
# actually changes (measured: zero noise while idle), so it interrupts the polling
# sleep and we rescan right away. If registration fails we fall back to pure polling.
$devEvt = $false
try {
  Register-WmiEvent -Class Win32_DeviceChangeEvent -SourceIdentifier 'tdkDevChg' -ErrorAction Stop | Out-Null
  $devEvt = $true
} catch {
  $devEvt = $false
}

$lastSig = ''
$lastFull = [datetime]::MinValue
# Windows exposes the real arrival time only through the PnP cmdlets (3s a call),
# so we track what we actually watch happen: devices present when the watcher
# starts get no "since", devices plugged in later get the moment we first saw them.
$seen = @{}
$firstScan = $true
while ($true) {
  $devices = Scan
  $live = @{}
  foreach ($d in $devices) {
    $devId = [string]$d['id']
    if (-not $firstScan) {
      if (-not $seen.ContainsKey($devId)) { $seen[$devId] = Get-Date }
      if (-not $d['since']) { $d['since'] = $seen[$devId].ToString('o') }
    }
    $live[$devId] = 1
  }
  foreach ($k in @($seen.Keys)) {
    if (-not $live.ContainsKey($k)) { $seen.Remove($k) }
  }
  $firstScan = $false
  $sig = (@($devices | ForEach-Object { "$($_.id)|$($_.problem)|$($_.battery)|$($_.name)|$($_.conn)" }) -join ';')
  # One unconditional frame a minute: battery / arrival time should refresh even when the signature is unchanged.
  $full = ((Get-Date) - $lastFull).TotalSeconds -ge 60
  if ($full) { $lastFull = Get-Date }
  if ($sig -ne $lastSig -or $EvenIfSame -or $full) {
    $lastSig = $sig
    Emit 'snapshot' $devices
  } else {
    Emit 'tick' @()
  }

  if ($devEvt) {
    $ev = Wait-Event -SourceIdentifier 'tdkDevChg' -Timeout $Tick
    if ($ev) {
      Remove-Event -EventIdentifier $ev.EventIdentifier
      # Nodes register one after another right after a plug, so wait a moment
      # before scanning and swallow the duplicate notifications that follow.
      Start-Sleep -Milliseconds 400
      while ($more = Wait-Event -SourceIdentifier 'tdkDevChg' -Timeout 0) {
        Remove-Event -EventIdentifier $more.EventIdentifier
      }
    }
  } else {
    Start-Sleep -Seconds $Tick
  }
}
