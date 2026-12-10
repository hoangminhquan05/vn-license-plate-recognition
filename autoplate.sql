-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Generation Time: May 31, 2026 at 03:59 PM
-- Server version: 10.4.32-MariaDB
-- PHP Version: 8.1.25

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `autoplate`
--

-- --------------------------------------------------------

--
-- Table structure for table `adminaccount`
--

CREATE TABLE `adminaccount` (
  `id` int(11) NOT NULL,
  `userName` varchar(50) DEFAULT NULL,
  `pass` varchar(50) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `adminaccount`
--

INSERT INTO `adminaccount` (`id`, `userName`, `pass`) VALUES
(1, 'admin1', 'admin1');

-- --------------------------------------------------------

--
-- Table structure for table `detection`
--

CREATE TABLE `detection` (
  `id` int(11) NOT NULL,
  `vehicle_type` varchar(50) DEFAULT NULL,
  `plate` varchar(50) DEFAULT NULL,
  `plate_img` varchar(255) DEFAULT NULL,
  `time` datetime DEFAULT NULL,
  `source_type` varchar(50) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `detection`
--

INSERT INTO `detection` (`id`, `vehicle_type`, `plate`, `plate_img`, `time`, `source_type`) VALUES
(1, 'Xe máy', '50N199999', 'https://res.cloudinary.com/draj7ffsn/image/upload/v1780219988/edbe6tjc8kspbzk1irrk.jpg', '2026-05-31 16:31:46', 'Ảnh'),
(2, 'Xe tải', '60C55555', 'https://res.cloudinary.com/draj7ffsn/image/upload/v1780222550/qbl5khbzpok1l6x6voga.png', '2026-05-31 17:14:43', 'Ảnh'),
(6, 'Xe máy', '77E101688', 'https://res.cloudinary.com/draj7ffsn/image/upload/v1780223741/autoplate/plates/eufram9ee6iaefn72mfr.jpg', '2026-05-31 17:35:40', 'Ảnh'),
(7, 'Xe máy', '92L109296', 'https://res.cloudinary.com/draj7ffsn/image/upload/v1780223743/autoplate/plates/mm5klwjtr3pvsrttivgy.jpg', '2026-05-31 17:35:41', 'Ảnh'),
(8, 'Ô tô', '73A22222', 'https://res.cloudinary.com/draj7ffsn/image/upload/v1780223954/Home/autoPlate/ks1hoi172zc6gfqephpt.jpg', '2026-05-31 17:39:12', 'Ảnh'),
(9, 'Xe máy', '71B366666', 'https://res.cloudinary.com/draj7ffsn/image/upload/v1780224655/autoPlate/plates/felshomcpsa4i5irhdva.jpg', '2026-05-31 17:50:53', 'Ảnh'),
(10, 'Xe máy', '43X52720', 'https://res.cloudinary.com/draj7ffsn/image/upload/v1780228310/autoPlate/plates/ausckelu8jm13lpzlczh.jpg', '2026-05-31 18:51:48', 'Video'),
(12, 'Ô tô', '92H06432', 'https://res.cloudinary.com/draj7ffsn/image/upload/v1780228312/autoPlate/plates/quc0e7rxepuhrea06ws6.jpg', '2026-05-31 18:51:50', 'Video');

--
-- Indexes for dumped tables
--

--
-- Indexes for table `adminaccount`
--
ALTER TABLE `adminaccount`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `detection`
--
ALTER TABLE `detection`
  ADD PRIMARY KEY (`id`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `adminaccount`
--
ALTER TABLE `adminaccount`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `detection`
--
ALTER TABLE `detection`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=13;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
